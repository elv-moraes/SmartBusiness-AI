import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { saleReaders, saleWriters } from './sales.permissions';
import { Prisma, type Sale, type UserRole } from '../generated/prisma/client';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import type {
  CancelSaleDto,
  CreateSaleDto,
  ListSalesDto,
} from './dto/sale.dto';
import {
  cents,
  type LockedProduct,
  normalizedLines,
  priceSale,
  sameLines,
} from './sale-pricing';

function details(companyId: string) {
  return {
    cancellation: true,
    items: {
      where: { companyId },
      orderBy: { productId: 'asc' },
      include: {
        movements: {
          where: { companyId },
          select: { id: true, type: true, quantity: true },
        },
      },
    },
  } satisfies Prisma.SaleInclude;
}
type Receipt = Prisma.SaleGetPayload<{ include: ReturnType<typeof details> }>;

function summary(sale: Sale & { cancellation: { saleId: string } | null }) {
  return {
    id: sale.id,
    createdAt: sale.createdAt,
    createdByUserId: sale.createdByUserId,
    status: sale.cancellation ? 'CANCELLED' : 'COMPLETED',
    subtotal: sale.subtotal.toFixed(2),
    discount: sale.discount.toFixed(2),
    total: sale.total.toFixed(2),
  };
}

function receipt(sale: Receipt) {
  const cancel = sale.cancellation;
  return {
    ...summary(sale),
    items: sale.items.map((item) => {
      const outgoing = item.movements.find((m) => m.type === 'SALE');
      const returned = item.movements.find((m) => m.type === 'SALE_RETURN');
      return {
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
        movementId: outgoing?.id,
        returnedQuantity: returned?.quantity ?? 0,
        returnMovementId: returned?.id ?? null,
      };
    }),
    cancellation: cancel
      ? {
          reason: cancel.reason,
          createdAt: cancel.createdAt,
          createdByUserId: cancel.createdByUserId,
        }
      : null,
  };
}

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockMovementsService,
  ) {}

  create(companyId: string, actor: string, key: string, dto: CreateSaleDto) {
    const lines = normalizedLines(dto.items);
    const discount = cents(dto.discount ?? '0');
    return this.withActor(companyId, actor, 'write', async (tx) => {
      await this.lock(tx, companyId, 'create', key);
      const existing = await tx.sale.findFirst({
        where: { companyId, idempotencyKey: key },
        select: { id: true },
      });
      if (existing) {
        // The nested reads in a replay must see a consistent cancellation and its movements.
        await this.lock(tx, companyId, 'sale', existing.id);
        const previous = await this.requireSale(tx, companyId, existing.id);
        if (
          !sameLines(lines, previous.items) ||
          cents(previous.discount.toFixed(2)) !== discount
        ) {
          throw new ConflictException(
            'Idempotency-Key já utilizada com outro comando.',
          );
        }
        return receipt(previous);
      }

      // Freeze the price, name and active flag until both the receipt and
      // the inventory movements are saved. Lock only this tenant's products.
      const ids = lines.map((line) => Prisma.sql`${line.productId}::uuid`);
      const products = await tx.$queryRaw<LockedProduct[]>`
        SELECT id, name, sale_price::text AS price, is_active AS active
        FROM public.products
        WHERE company_id = ${companyId}::uuid AND id IN (${Prisma.join(ids)})
        ORDER BY id FOR UPDATE
      `;
      const { items, amounts } = priceSale(lines, products, discount);
      const sale = await tx.sale.create({
        data: {
          companyId,
          createdByUserId: actor,
          idempotencyKey: key,
          ...amounts,
        },
        select: { id: true },
      });
      await tx.saleItem.createMany({
        data: items.map((item) => ({ ...item, companyId, saleId: sale.id })),
      });
      await this.stock.recordSaleMovements(
        tx,
        companyId,
        actor,
        sale.id,
        'SALE',
        lines,
      );
      return receipt(await this.requireSale(tx, companyId, sale.id));
    });
  }

  cancel(
    companyId: string,
    actor: string,
    saleId: string,
    key: string,
    dto: CancelSaleDto,
  ) {
    const lines = normalizedLines(dto.returnedItems);
    return this.withActor(companyId, actor, 'write', async (tx) => {
      // Different keys for the same sale and the same key for different
      // sales must both serialize. Ledger tables need no UPDATE permission.
      await this.lock(tx, companyId, 'cancel', key);
      await this.lock(tx, companyId, 'sale', saleId.toLowerCase());
      const sale = await this.requireSale(tx, companyId, saleId);
      if (sale.cancellation) {
        const previous = receipt(sale);
        const returned = previous.items
          .filter((i) => i.returnedQuantity > 0)
          .map((i) => ({
            productId: i.productId,
            quantity: i.returnedQuantity,
          }));
        if (
          sale.cancellation.idempotencyKey === key &&
          sale.cancellation.reason === dto.reason &&
          sameLines(lines, returned)
        )
          return previous;
        throw new ConflictException('Venda já cancelada.');
      }
      if (
        await tx.saleCancellation.findFirst({
          where: { companyId, idempotencyKey: key },
          select: { saleId: true },
        })
      ) {
        throw new ConflictException(
          'Idempotency-Key já utilizada em outro cancelamento.',
        );
      }
      const sold = new Map(
        sale.items.map((item) => [item.productId, item.quantity]),
      );
      if (
        lines.some((line) => line.quantity > (sold.get(line.productId) ?? 0))
      ) {
        throw new BadRequestException(
          'Devolução incompatível com os itens vendidos.',
        );
      }
      await this.stock.recordSaleMovements(
        tx,
        companyId,
        actor,
        saleId,
        'SALE_RETURN',
        lines,
      );
      // The cancellation seals the returns for this sale in the same transaction.
      await tx.saleCancellation.create({
        data: {
          companyId,
          saleId,
          createdByUserId: actor,
          idempotencyKey: key,
          reason: dto.reason,
        },
      });
      return receipt(await this.requireSale(tx, companyId, saleId));
    });
  }

  findOne(companyId: string, actor: string, id: string) {
    return this.withActor(companyId, actor, 'read', async (tx) =>
      receipt(await this.requireSale(tx, companyId, id)),
    );
  }

  findAll(companyId: string, actor: string, query: ListSalesDto) {
    const { page, limit, status, productId } = query;
    const gte = query.startDate ? new Date(query.startDate) : undefined;
    const lte = query.endDate ? new Date(query.endDate) : undefined;
    if (
      (gte && !Number.isFinite(gte.getTime())) ||
      (lte && !Number.isFinite(lte.getTime())) ||
      (gte && lte && gte > lte)
    ) {
      throw new BadRequestException('Período de venda inválido.');
    }
    const where: Prisma.SaleWhereInput = {
      companyId,
      createdAt: { gte, lte },
      items: productId ? { some: { companyId, productId } } : undefined,
      cancellation: status
        ? status === 'CANCELLED'
          ? { is: { companyId } }
          : { is: null }
        : undefined,
    };
    return this.withActor(companyId, actor, 'read', async (tx) => {
      const rows = await tx.sale.findMany({
        where,
        include: { cancellation: { select: { saleId: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.sale.count({ where });
      return {
        data: rows.map(summary),
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  private withActor<T>(
    companyId: string,
    actor: string,
    access: 'read' | 'write',
    run: (tx: PrismaTransactionClient) => Promise<T>,
  ) {
    const writing = access === 'write';
    return this.prisma.withCompanyContext(
      companyId,
      async (tx) => {
        // A token can outlive a demotion or deactivation. On writes the
        // shared row lock keeps that decision valid up to commit.
        const [user] = await tx.$queryRaw<{ role: UserRole }[]>`
          SELECT role::text AS role FROM public.users
          WHERE id = ${actor}::uuid AND company_id = ${companyId}::uuid AND is_active
          ${writing ? Prisma.sql`FOR SHARE` : Prisma.empty}
        `;
        if (!user) throw new UnauthorizedException('Sessão inválida.');
        const roles = writing ? saleWriters : saleReaders;
        if (!roles.includes(user.role))
          throw new ForbiddenException('Operação não permitida.');
        return run(tx);
      },
      {
        // After an advisory-lock wait, commands must see the previous commit.
        // Read-only requests use one snapshot for all related rows.
        isolationLevel: writing
          ? Prisma.TransactionIsolationLevel.ReadCommitted
          : Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  private async requireSale(
    tx: PrismaTransactionClient,
    companyId: string,
    id: string,
  ) {
    const sale = await tx.sale.findFirst({
      where: { companyId, id },
      include: details(companyId),
    });
    if (!sale) throw new NotFoundException('Venda não encontrada.');
    return sale;
  }

  private async lock(
    tx: PrismaTransactionClient,
    companyId: string,
    scope: 'create' | 'cancel' | 'sale',
    id: string,
  ) {
    const key = `sales:${companyId.toLowerCase()}:${scope}:${id}`;
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import { Prisma, type Sale } from '../generated/prisma/client';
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

  create(actor: JwtPayload, key: string, dto: CreateSaleDto) {
    const lines = normalizedLines(dto.items);
    const discount = cents(dto.discount ?? '0');
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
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
            createdByUserId: actor.sub,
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
          actor.sub,
          sale.id,
          'SALE',
          lines,
        );
        return receipt(await this.requireSale(tx, companyId, sale.id));
      },
    );
  }

  cancel(actor: JwtPayload, saleId: string, key: string, dto: CancelSaleDto) {
    const lines = normalizedLines(dto.returnedItems);
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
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
          actor.sub,
          saleId,
          'SALE_RETURN',
          lines,
        );
        // The cancellation seals the returns for this sale in the same transaction.
        await tx.saleCancellation.create({
          data: {
            companyId,
            saleId,
            createdByUserId: actor.sub,
            idempotencyKey: key,
            reason: dto.reason,
          },
        });
        return receipt(await this.requireSale(tx, companyId, saleId));
      },
    );
  }

  findOne(actor: JwtPayload, id: string) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) =>
      receipt(await this.requireSale(tx, companyId, id)),
    );
  }

  findAll(actor: JwtPayload, query: ListSalesDto) {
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
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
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

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, managementRead, readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import {
  Prisma,
  StockMovement,
  StockMovementType,
} from '../generated/prisma/client';
import { randomUUID } from 'node:crypto';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import {
  CreateStockMovementDto,
  manualTypes,
  normalizeNote,
} from './dto/create-stock-movement.dto';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto';

function visibleMovement(row: StockMovement, link: boolean) {
  const { appointmentId, ...visible } = row;
  return link && appointmentId ? row : visible;
}

@Injectable()
export class StockMovementsService {
  constructor(private readonly prisma: PrismaService) {}

  create(
    actor: JwtPayload,
    idempotencyKey: string,
    dto: CreateStockMovementDto,
  ) {
    if (!manualTypes.includes(dto.type)) {
      throw new BadRequestException('Tipo de movimentação manual inválido.');
    }
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        // Serialize only replays of this tenant/key. Transaction-scoped locks are
        // released on commit/rollback; hash collisions cause contention, not leaks.
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${`${companyId.toLowerCase()}:${idempotencyKey}`}, 0))`;
        const previous = await tx.stockMovement.findFirst({
          where: { companyId, idempotencyKey },
        });
        const note = normalizeNote(dto.note);
        if (previous) {
          this.requireSameCommand(previous, dto, note);
          return visibleMovement(previous, true);
        }

        const outgoing =
          dto.type === StockMovementType.ADJUSTMENT_OUT ||
          dto.type === StockMovementType.LOSS;
        const delta = outgoing ? -dto.quantity : dto.quantity;
        const newQuantity = await this.changeBalance(
          tx,
          companyId,
          dto.productId,
          delta,
        );
        const movement = await tx.stockMovement.create({
          data: {
            companyId,
            productId: dto.productId,
            type: dto.type,
            quantity: dto.quantity,
            previousQuantity: newQuantity - delta,
            newQuantity,
            note,
            idempotencyKey,
            createdByUserId: actor.sub,
          },
        });
        return visibleMovement(movement, true);
      },
    );
  }

  recordSaleMovements(
    tx: PrismaTransactionClient,
    companyId: string,
    createdByUserId: string,
    saleId: string,
    type: 'SALE' | 'SALE_RETURN',
    items: readonly { productId: string; quantity: number }[],
  ) {
    return this.recordLinked(
      tx,
      companyId,
      createdByUserId,
      { saleId, type },
      items,
    );
  }

  recordServiceUsage(
    tx: PrismaTransactionClient,
    companyId: string,
    createdByUserId: string,
    appointmentId: string,
    items: readonly { productId: string; quantity: number }[],
  ) {
    return this.recordLinked(
      tx,
      companyId,
      createdByUserId,
      { appointmentId, type: 'SERVICE_USAGE' },
      items,
    );
  }

  // The caller owns the transaction. Sales, returns and services acquire
  // product locks in UUID order, even when the input order differs.
  private async recordLinked(
    tx: PrismaTransactionClient,
    companyId: string,
    createdByUserId: string,
    source:
      | { saleId: string; type: 'SALE' | 'SALE_RETURN' }
      | { appointmentId: string; type: 'SERVICE_USAGE' },
    items: readonly { productId: string; quantity: number }[],
  ) {
    if (!items.length) return;
    const data: Prisma.StockMovementCreateManyInput[] = [];
    for (const { productId, quantity } of items.toSorted((a, b) =>
      a.productId.localeCompare(b.productId),
    )) {
      const delta = source.type === 'SALE_RETURN' ? quantity : -quantity;
      const newQuantity = await this.changeBalance(
        tx,
        companyId,
        productId,
        delta,
        source.type === 'SERVICE_USAGE',
      );
      data.push({
        companyId,
        productId,
        ...source,
        quantity,
        createdByUserId,
        previousQuantity: newQuantity - delta,
        newQuantity,
        // One client key covers the entire command, never one key per item.
        idempotencyKey: randomUUID(),
      });
    }
    await tx.stockMovement.createMany({ data });
  }

  private async changeBalance(
    tx: PrismaTransactionClient,
    companyId: string,
    productId: string,
    delta: number,
    requireActive = false,
  ) {
    const outgoing = delta < 0;
    const quantity = Math.abs(delta);
    // One UPDATE both checks capacity and changes the balance. RETURNING is
    // the balance protected by this row's write lock, never a stale pre-read.
    const rows = await tx.$queryRaw<{ newQuantity: number }[]>`
        UPDATE public.products
        SET stock_quantity = stock_quantity + ${delta}::integer,
            updated_at = clock_timestamp()
        WHERE id = ${productId}::uuid AND company_id = ${companyId}::uuid
          AND (NOT ${requireActive}::boolean OR is_active)
          AND stock_quantity >= ${outgoing ? quantity : 0}::integer
          AND stock_quantity <= ${outgoing ? 2147483647 : 2147483647 - quantity}::integer
        RETURNING stock_quantity AS "newQuantity"
      `;
    if (rows.length === 0) {
      const product = await tx.product.findFirst({
        where: { id: productId, companyId },
        select: { id: true, isActive: requireActive || undefined },
      });
      if (!product) throw new NotFoundException('Produto não encontrado.');
      if (requireActive && !product.isActive)
        throw new ConflictException('Produto inativo.');
      throw new ConflictException(
        outgoing
          ? 'Saldo de estoque insuficiente.'
          : 'Limite de quantidade de estoque excedido.',
      );
    }
    return rows[0].newQuantity;
  }

  findAll(actor: JwtPayload, query: ListStockMovementsDto) {
    if (
      query.startDate &&
      query.endDate &&
      new Date(query.startDate) > new Date(query.endDate)
    ) {
      throw new BadRequestException(
        'Data inicial deve ser anterior ou igual à data final.',
      );
    }
    return withActor(
      this.prisma,
      actor,
      readAccess,
      async (tx, companyId, can) => {
        const where: Prisma.StockMovementWhereInput = {
          companyId,
          productId: query.productId,
          type: query.type,
          createdAt: {
            gte: query.startDate ? new Date(query.startDate) : undefined,
            lte: query.endDate ? new Date(query.endDate) : undefined,
          },
        };
        const [data, total] = await Promise.all([
          tx.stockMovement.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          tx.stockMovement.count({ where }),
        ]);
        return {
          data: data.map((row) => visibleMovement(row, can(managementRead))),
          meta: {
            page: query.page,
            limit: query.limit,
            total,
            totalPages: Math.ceil(total / query.limit),
          },
        };
      },
    );
  }

  findOne(id: string, actor: JwtPayload) {
    return withActor(
      this.prisma,
      actor,
      readAccess,
      async (tx, companyId, can) => {
        const movement = await tx.stockMovement.findFirst({
          where: { id, companyId },
        });
        if (!movement)
          throw new NotFoundException('Movimentação não encontrada.');
        return visibleMovement(movement, can(managementRead));
      },
    );
  }

  private requireSameCommand(
    previous: StockMovement,
    dto: CreateStockMovementDto,
    note: string | null,
  ) {
    if (
      previous.productId !== dto.productId.toLowerCase() ||
      previous.type !== dto.type ||
      previous.quantity !== dto.quantity ||
      previous.note !== note
    ) {
      throw new ConflictException(
        'Idempotency-Key já utilizada com outro comando.',
      );
    }
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, readAccess } from '../auth/permissions';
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
          return previous;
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
        return tx.stockMovement.create({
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
      },
    );
  }

  // Caller owns the sale transaction. Always acquire product locks in the
  // same order for sales and cancellations, including partial returns.
  async recordSaleMovements(
    tx: PrismaTransactionClient,
    companyId: string,
    createdByUserId: string,
    saleId: string,
    type: 'SALE' | 'SALE_RETURN',
    items: readonly { productId: string; quantity: number }[],
  ) {
    if (!items.length) return;
    const data: Prisma.StockMovementCreateManyInput[] = [];
    for (const { productId, quantity } of items.toSorted((a, b) =>
      a.productId.localeCompare(b.productId),
    )) {
      const delta = type === 'SALE' ? -quantity : quantity;
      const newQuantity = await this.changeBalance(
        tx,
        companyId,
        productId,
        delta,
      );
      data.push({
        companyId,
        productId,
        saleId,
        type,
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
          AND stock_quantity >= ${outgoing ? quantity : 0}::integer
          AND stock_quantity <= ${outgoing ? 2147483647 : 2147483647 - quantity}::integer
        RETURNING stock_quantity AS "newQuantity"
      `;
    if (rows.length === 0) {
      const product = await tx.product.findFirst({
        where: { id: productId, companyId },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Produto não encontrado.');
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
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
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
        data,
        meta: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      };
    });
  }

  findOne(id: string, actor: JwtPayload) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
      const movement = await tx.stockMovement.findFirst({
        where: { id, companyId },
      });
      if (!movement)
        throw new NotFoundException('Movimentação não encontrada.');
      return movement;
    });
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

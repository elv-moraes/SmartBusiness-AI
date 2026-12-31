import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, managementRead } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import type { PaginationDto } from '../common/dto/pagination.dto';
import { normalizedLines, sameLines } from '../common/product-lines';
import type { Appointment, Prisma } from '../generated/prisma/client';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { handleSlotError, lockCommand, reserveSlot } from './appointment-slot';
import type {
  BookAppointmentDto,
  CancelAppointmentDto,
  CompleteAppointmentDto,
  ListAppointmentsDto,
  RescheduleDto,
} from './dto/appointment.dto';

function summary(row: Appointment) {
  return {
    id: row.id,
    customerId: row.customerId,
    professionalId: row.professionalId,
    serviceId: row.serviceId,
    serviceName: row.serviceName,
    price: row.price.toFixed(2),
    durationMinutes: row.durationMinutes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    version: row.version,
    closedAt: row.closedAt,
  };
}

async function load(
  tx: PrismaTransactionClient,
  companyId: string,
  id: string,
) {
  const row = await tx.appointment.findFirst({
    where: { companyId, id },
    include: {
      movements: {
        where: { companyId, type: 'SERVICE_USAGE' },
        orderBy: { productId: 'asc' },
        select: { id: true, productId: true, quantity: true },
      },
    },
  });
  if (!row) throw new NotFoundException('Atendimento não encontrado.');
  return row;
}

function detail(row: Awaited<ReturnType<typeof load>>) {
  return {
    ...summary(row),
    originalStartsAt: row.originalStartsAt,
    createdAt: row.createdAt,
    createdByUserId: row.createdByUserId,
    updatedAt: row.updatedAt,
    updatedByUserId: row.updatedByUserId,
    cancellationReason: row.cancellationReason,
    materials: row.movements.map(({ id, productId, quantity }) => ({
      movementId: id,
      productId,
      quantity,
    })),
  };
}

async function lockAppointment(
  tx: PrismaTransactionClient,
  companyId: string,
  id: string,
) {
  // Re-read after waiting so both the status and all debits reflect the same closure.
  await tx.$queryRaw`SELECT id FROM public.appointments WHERE company_id=${companyId}::uuid AND id=${id}::uuid FOR UPDATE`;
  return load(tx, companyId, id);
}

function requireScheduled(row: Appointment, version: number) {
  if (row.status !== 'SCHEDULED' || row.version !== version)
    throw new ConflictException(
      'Atendimento encerrado ou versão desatualizada. Recarregue a agenda.',
    );
}

function keyConflict(): never {
  throw new ConflictException(
    'Idempotency-Key já utilizada com outro comando.',
  );
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockMovementsService,
  ) {}

  professionals(actor: JwtPayload, { page, limit }: PaginationDto) {
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        const where = { companyId, isActive: true };
        const data = await tx.user.findMany({
          where,
          select: { id: true, name: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const total = await tx.user.count({ where });
        return {
          data,
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
      },
    );
  }

  findAll(
    actor: JwtPayload,
    {
      page,
      limit,
      customerId,
      professionalId,
      serviceId,
      status,
      startDate,
      endDate,
    }: ListAppointmentsDto,
  ) {
    const from = startDate ? new Date(startDate) : undefined;
    const until = endDate ? new Date(endDate) : undefined;
    if (from && until && from >= until)
      throw new BadRequestException(
        'O fim do período deve ser posterior ao início.',
      );
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        // Include bookings that started before the visible calendar window.
        const where: Prisma.AppointmentWhereInput = {
          companyId,
          customerId,
          professionalId,
          serviceId,
          status,
          startsAt: until ? { lt: until } : undefined,
          endsAt: from ? { gt: from } : undefined,
        };
        const rows = await tx.appointment.findMany({
          where,
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const total = await tx.appointment.count({ where });
        return {
          data: rows.map(summary),
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
      },
    );
  }

  findOne(actor: JwtPayload, id: string) {
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => detail(await load(tx, companyId, id)),
    );
  }

  create(actor: JwtPayload, key: string, dto: BookAppointmentDto) {
    const participants = {
      customerId: dto.customerId.toLowerCase(),
      professionalId: dto.professionalId.toLowerCase(),
      serviceId: dto.serviceId.toLowerCase(),
    };
    const originalStartsAt = new Date(dto.startsAt);
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        await lockCommand(tx, companyId, 'booking', key);
        const existing = await tx.appointment.findFirst({
          where: { companyId, idempotencyKey: key },
          select: { id: true },
        });
        if (existing) {
          const row = await lockAppointment(tx, companyId, existing.id);
          if (
            row.customerId !== participants.customerId ||
            row.serviceId !== participants.serviceId ||
            row.professionalId !== participants.professionalId ||
            row.originalStartsAt.getTime() !== originalStartsAt.getTime()
          )
            keyConflict();
          return detail(row);
        }
        const slot = await reserveSlot(
          tx,
          companyId,
          participants,
          originalStartsAt,
        );
        const row = await tx.appointment.create({
          data: {
            companyId,
            ...participants,
            ...slot,
            originalStartsAt,
            createdByUserId: actor.sub,
            updatedByUserId: actor.sub,
            idempotencyKey: key,
          },
        });
        return detail({ ...row, movements: [] });
      },
    ).catch(handleSlotError);
  }

  reschedule(actor: JwtPayload, id: string, dto: RescheduleDto) {
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        const row = await lockAppointment(tx, companyId, id);
        requireScheduled(row, dto.version);
        const start = new Date(dto.startsAt);
        if (start.getTime() === row.startsAt.getTime())
          throw new BadRequestException('Informe outro horário.');
        // A time change preserves the price, name and duration originally agreed.
        const { startsAt, endsAt } = await reserveSlot(
          tx,
          companyId,
          row,
          start,
          row,
        );
        const updated = await tx.appointment.update({
          where: { id, companyId },
          data: {
            startsAt,
            endsAt,
            updatedByUserId: actor.sub,
            version: { increment: 1 },
          },
        });
        return detail({ ...updated, movements: [] });
      },
    ).catch(handleSlotError);
  }

  close(
    actor: JwtPayload,
    id: string,
    key: string,
    dto: CompleteAppointmentDto | CancelAppointmentDto,
  ) {
    const status = 'materials' in dto ? 'COMPLETED' : 'CANCELLED';
    const materials = 'materials' in dto ? normalizedLines(dto.materials) : [];
    const cancellationReason = 'reason' in dto ? dto.reason : null;
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        await lockCommand(tx, companyId, 'closing', key);
        const row = await lockAppointment(tx, companyId, id);
        if (row.closeKey === key) {
          if (
            row.status !== status ||
            row.version !== dto.version + 1 ||
            row.cancellationReason !== cancellationReason ||
            !sameLines(materials, row.movements)
          )
            keyConflict();
          return detail(row);
        }
        requireScheduled(row, dto.version);
        if (
          await tx.appointment.findFirst({
            where: { companyId, closeKey: key },
            select: { id: true },
          })
        )
          keyConflict();
        const [{ now }] = await tx.$queryRaw<
          { now: Date }[]
        >`SELECT clock_timestamp() AS now`;
        if (status === 'COMPLETED' && now < row.startsAt)
          throw new ConflictException('O atendimento ainda não começou.');
        await tx.appointment.update({
          where: { id, companyId },
          data: {
            status,
            closedAt: now,
            closeKey: key,
            cancellationReason,
            updatedByUserId: actor.sub,
            version: { increment: 1 },
          },
        });
        if (materials.length)
          await this.stock.recordServiceUsage(
            tx,
            companyId,
            actor.sub,
            id,
            materials,
          );
        return detail(await load(tx, companyId, id));
      },
    );
  }
}

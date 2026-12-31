import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { PrismaTransactionClient } from '../prisma/prisma.service';

function slotConflict(): never {
  throw new ConflictException(
    'O cliente ou o profissional já tem um atendimento nesse horário.',
  );
}

// An independent transaction may commit after the availability check.
// Only translate PostgreSQL exclusion violations for appointment writes.
export function handleSlotError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.meta?.modelName === 'Appointment'
  ) {
    const adapter = error.meta.driverAdapterError;
    const cause = adapter instanceof Error ? adapter.cause : undefined;
    if (
      typeof cause === 'object' &&
      cause !== null &&
      'originalCode' in cause &&
      cause.originalCode === '23P01'
    )
      slotConflict();
  }
  throw error;
}

export async function lockCommand(
  tx: PrismaTransactionClient,
  companyId: string,
  scope: 'booking' | 'closing' | 'professional' | 'customer',
  value: string,
) {
  const resource = `appointments:${companyId.toLowerCase()}:${scope}:${value}`;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${resource},0))`;
}

interface Participants {
  customerId: string;
  professionalId: string;
  serviceId: string;
}

export function interval(startsAt: Date, durationMinutes: number) {
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
  if (!Number.isFinite(endsAt.getTime()) || endsAt.getUTCFullYear() > 9999)
    throw new BadRequestException('Horário fora do intervalo permitido.');
  return { startsAt, endsAt };
}

export async function reserveSlot(
  tx: PrismaTransactionClient,
  companyId: string,
  { customerId, professionalId, serviceId }: Participants,
  startsAt: Date,
  current?: { id: string; durationMinutes: number },
) {
  // Serialize competing requests even for a calendar that has no bookings yet.
  // PostgreSQL exclusion constraints independently enforce both half-open slots.
  await lockCommand(tx, companyId, 'professional', professionalId);
  await lockCommand(tx, companyId, 'customer', customerId);

  // Avoid waiting on an account editor holding the professional while it
  // waits for the actor locked by withActor. A busy account can be retried.
  const [professional] = await tx.$queryRaw<{ active: boolean }[]>`
  SELECT is_active AS active FROM public.users
  WHERE company_id=${companyId}::uuid AND id=${professionalId}::uuid
  FOR SHARE SKIP LOCKED`;
  if (!professional) {
    if (
      await tx.user.findFirst({
        where: { id: professionalId, companyId },
        select: { id: true },
      })
    ) {
      throw new ConflictException(
        'Profissional em atualização. Tente novamente.',
      );
    }
    throw new NotFoundException('Profissional não encontrado.');
  }
  if (!professional.active)
    throw new ConflictException('Profissional inativo.');

  const [customer] = await tx.$queryRaw<{ active: boolean }[]>`
  SELECT is_active AS active FROM public.customers
  WHERE company_id=${companyId}::uuid AND id=${customerId}::uuid FOR SHARE`;
  if (!customer) throw new NotFoundException('Cliente não encontrado.');
  if (!customer.active) throw new ConflictException('Cliente inativo.');

  const [service] = await tx.$queryRaw<
    { name: string; duration: number; price: string; active: boolean }[]
  >`
  SELECT name,duration_minutes AS duration,price::text AS price,is_active AS active
  FROM public.services WHERE company_id=${companyId}::uuid AND id=${serviceId}::uuid FOR SHARE`;
  if (!service) throw new NotFoundException('Serviço não encontrado.');
  if (!service.active) throw new ConflictException('Serviço inativo.');

  const durationMinutes = current?.durationMinutes ?? service.duration;
  const slot = interval(startsAt, durationMinutes);
  const conflict = await tx.appointment.findFirst({
    where: {
      companyId,
      id: current ? { not: current.id } : undefined,
      status: { not: 'CANCELLED' },
      OR: [{ professionalId }, { customerId }],
      startsAt: { lt: slot.endsAt },
      endsAt: { gt: slot.startsAt },
    },
    select: { id: true },
  });
  if (conflict) slotConflict();
  return {
    ...slot,
    durationMinutes,
    price: service.price,
    serviceName: service.name,
  };
}

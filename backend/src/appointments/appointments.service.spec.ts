import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type {
  PrismaService,
  PrismaTransactionClient,
} from '../prisma/prisma.service';
import type { StockMovementsService } from '../stock-movements/stock-movements.service';
import { handleSlotError, interval, reserveSlot } from './appointment-slot';
import { AppointmentsService } from './appointments.service';
import { ListAppointmentsDto } from './dto/appointment.dto';

const actor = { sub: 'me', role: 'OWNER', companyId: 'tenant' } as const;
const participants = {
  customerId: 'client',
  professionalId: 'operator',
  serviceId: 'catalog',
};
const start = new Date('2025-01-02T01:30:00+02:00');
const row = {
  ...participants,
  id: 'visit',
  price: new Prisma.Decimal('0.10'),
  durationMinutes: 60,
  serviceName: 'Corte',
  status: 'SCHEDULED',
  version: 1,
  originalStartsAt: start,
  startsAt: start,
  endsAt: new Date('2025-01-02T00:30:00Z'),
  movements: [],
  closeKey: null,
  cancellationReason: null,
};

describe('Reservation rules', () => {
  const tx = {
    $queryRaw: jest.fn(),
    appointment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
    },
    user: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
  };
  const client = tx as unknown as PrismaTransactionClient;
  const stock = { recordServiceUsage: jest.fn() };
  const context = jest.fn();
  const service = new AppointmentsService(
    { withCompanyContext: context } as unknown as PrismaService,
    stock as unknown as StockMovementsService,
  );
  const active = [{ active: true }];
  const terms = [{ active: true, name: 'Corte', price: '0.10', duration: 45 }];
  const identity = [{ id: actor.sub, role: 'OWNER' }];
  const book = () =>
    service.create(actor, 'key', {
      ...participants,
      startsAt: start.toISOString(),
    });
  const complete = () =>
    service.close(actor, row.id, 'key', {
      version: 1,
      materials: [{ productId: 'Item', quantity: 2 }],
    });
  const reserve = () => reserveSlot(client, 'tenant', participants, start);
  beforeEach(() => {
    jest.resetAllMocks();
    context.mockImplementation(
      (_company: string, fn: (c: typeof tx) => unknown) => fn(tx),
    );
    tx.$queryRaw.mockResolvedValue(identity);
  });
  it('uses elapsed minutes across midnight and rejects unrepresentable instants', () => {
    expect(interval(start, 60)).toEqual({
      startsAt: start,
      endsAt: row.endsAt,
    });
    expect(() => interval(new Date('9999-12-31T23:59:00Z'), 5)).toThrow(
      BadRequestException,
    );
  });
  it.each([null, { id: 'me', role: 'EMPLOYEE' }])(
    'revalidates permission before replay %#',
    async (member) => {
      tx.$queryRaw.mockResolvedValue(member ? [member] : []);
      await expect(book()).rejects.toThrow(
        member ? ForbiddenException : UnauthorizedException,
      );
      expect(tx.appointment.findFirst).not.toHaveBeenCalled();
    },
  );
  it('rechecks current roles on private history and filters exact overlaps', async () => {
    const dto = Object.assign(new ListAppointmentsDto(), {
      customerId: 'c',
      startDate: start.toISOString(),
      endDate: row.endsAt.toISOString(),
    });
    tx.appointment.findMany.mockResolvedValue([row]);
    tx.appointment.count.mockResolvedValue(1);
    const result = await service.findAll(actor, dto);
    expect(result.data[0].price).toBe('0.10');
    expect(tx.appointment.count).toHaveBeenCalledWith({
      where: {
        companyId: 'tenant',
        customerId: 'c',
        startsAt: { lt: row.endsAt },
        endsAt: { gt: start },
      },
    });
    expect(context).toHaveBeenCalledWith('tenant', expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
    expect(() =>
      service.findAll(actor, { ...dto, endDate: dto.startDate }),
    ).toThrow(BadRequestException);
  });
  it('projects only public professional fields', async () => {
    tx.user.findMany.mockResolvedValue([]);
    tx.user.count.mockResolvedValue(0);
    const result = await service.professionals(actor, { page: 1, limit: 5 });
    expect(result.meta.totalPages).toBe(0);
    expect(tx.user.findMany).toHaveBeenCalledWith({
      where: { companyId: 'tenant', isActive: true },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: 0,
      take: 5,
    });
  });
  it('uses a half-open overlap check for both calendars and the locked catalog price', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce(identity)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(active)
      .mockResolvedValueOnce(active)
      .mockResolvedValueOnce(terms);
    tx.appointment.create.mockImplementation(({ data }: { data: object }) => ({
      ...data,
      id: 'id',
      price: row.price,
    }));
    const visit = await book();
    expect(visit.durationMinutes).toBe(45);
    expect(visit.price).toBe('0.10');
    expect(tx.appointment.findFirst).toHaveBeenLastCalledWith({
      where: {
        companyId: 'tenant',
        OR: [{ professionalId: 'operator' }, { customerId: 'client' }],
        status: { not: 'CANCELLED' },
        startsAt: { lt: visit.endsAt },
        endsAt: { gt: start },
      },
      select: { id: true },
    });
  });
  it.each([
    { person: [], customer: active, service: terms, error: NotFoundException },
    {
      person: [{ active: false }],
      customer: active,
      service: terms,
      error: ConflictException,
    },
    { person: active, customer: [], service: terms, error: NotFoundException },
    {
      person: active,
      customer: [{ active: false }],
      service: terms,
      error: ConflictException,
    },
    { person: active, customer: active, service: [], error: NotFoundException },
    {
      person: active,
      customer: active,
      service: [{ active: false }],
      error: ConflictException,
    },
  ])('refuses unavailable participants and services %#', async (data) => {
    tx.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(data.person)
      .mockResolvedValueOnce(data.customer)
      .mockResolvedValueOnce(data.service);
    await expect(reserve()).rejects.toThrow(data.error);
    expect(tx.appointment.findFirst).not.toHaveBeenCalled();
  });
  it('distinguishes a busy account from a missing one', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    tx.user.findFirst.mockResolvedValue({ id: 'operator' });
    await expect(reserve()).rejects.toThrow(ConflictException);
  });
  it('prevents an overlap before writing', async () => {
    tx.$queryRaw.mockResolvedValue(terms);
    tx.appointment.findFirst.mockResolvedValue({ id: 'taken' });
    await expect(reserve()).rejects.toThrow(ConflictException);
  });
  it('translates only PostgreSQL exclusion errors on appointments', () => {
    const failure = (modelName: string, originalCode: string) =>
      new Prisma.PrismaClientKnownRequestError('database error', {
        clientVersion: 'test',
        code: 'P2039',
        meta: {
          modelName,
          driverAdapterError: new Error('driver error', {
            cause: { originalCode },
          }),
        },
      });
    expect(() => handleSlotError(failure('Appointment', '23P01'))).toThrow(
      ConflictException,
    );
    for (const error of [
      failure('Appointment', '23514'),
      failure('Product', '23P01'),
      new Error('unrelated failure'),
    ]) {
      expect(() => handleSlotError(error)).toThrow(error);
    }
  });

  it('keeps the original duration and price when moving an appointment', async () => {
    tx.$queryRaw.mockResolvedValueOnce(identity).mockResolvedValue(terms);
    tx.appointment.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce(null);
    tx.appointment.update.mockImplementation(
      ({ data }: { data: { startsAt: Date; endsAt: Date } }) => ({
        ...row,
        ...data,
        version: 2,
      }),
    );
    const next = await service.reschedule(actor, row.id, {
      version: 1,
      startsAt: row.endsAt.toISOString(),
    });
    expect(next.endsAt.getTime() - next.startsAt.getTime()).toBe(3600000);
    expect(next.price).toBe('0.10');
  });
  it('never edits a closed or missing appointment', async () => {
    tx.appointment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...row, status: 'CANCELLED' });
    await expect(complete()).rejects.toThrow(NotFoundException);
    await expect(complete()).rejects.toThrow(ConflictException);
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });
  it('propagates a failed ledger insert to roll back the same transaction', async () => {
    tx.appointment.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce(null);
    tx.$queryRaw
      .mockResolvedValueOnce(identity)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ now: row.endsAt }]);
    const error = new Error('insert');
    stock.recordServiceUsage.mockRejectedValue(error);
    await expect(complete()).rejects.toBe(error);
    expect(stock.recordServiceUsage).toHaveBeenCalledWith(
      tx,
      'tenant',
      'me',
      'visit',
      [{ productId: 'item', quantity: 2 }],
    );
    expect(context).toHaveBeenCalledTimes(1);
  });
  it('replays original booking against current state and rejects a changed payload', async () => {
    tx.appointment.findFirst
      .mockResolvedValueOnce({ id: 'visit' })
      .mockResolvedValueOnce({ ...row, startsAt: row.endsAt, version: 2 })
      .mockResolvedValueOnce({ id: 'visit' })
      .mockResolvedValueOnce({ ...row, professionalId: 'other' });
    await expect(book()).resolves.toMatchObject({
      version: 2,
      startsAt: row.endsAt,
    });
    await expect(book()).rejects.toThrow(ConflictException);
    expect(tx.appointment.create).not.toHaveBeenCalled();
  });
  it('blocks mismatched closure keys, statuses or quantities', async () => {
    tx.appointment.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({ id: 'another' })
      .mockResolvedValueOnce({
        ...row,
        status: 'CANCELLED',
        version: 2,
        closeKey: 'key',
      })
      .mockResolvedValueOnce({
        ...row,
        status: 'COMPLETED',
        version: 2,
        closeKey: 'key',
        movements: [{ productId: 'item', quantity: 3 }],
      });
    for (let i = 0; i < 3; i++)
      await expect(complete()).rejects.toThrow(ConflictException);
    expect(stock.recordServiceUsage).not.toHaveBeenCalled();
  });

  it('includes movement identifiers only in the private detail', async () => {
    tx.appointment.findFirst.mockResolvedValue({
      ...row,
      status: 'COMPLETED',
      closeKey: 'key',
      movements: [{ id: 'movement', productId: 'part', quantity: 1 }],
    });
    const visit = await service.findOne(actor, row.id);
    expect(visit.materials).toEqual([
      { movementId: 'movement', productId: 'part', quantity: 1 },
    ]);
    expect(visit).not.toHaveProperty('closeKey');
  });
  it('rejects a move to the same instant before reserving another slot', async () => {
    tx.appointment.findFirst.mockResolvedValue(row);
    await expect(
      service.reschedule(actor, row.id, {
        version: 1,
        startsAt: start.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });
  it('uses the database clock to reject premature completion', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce(identity)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ now: new Date(start.getTime() - 1) }]);
    tx.appointment.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce(null);
    await expect(complete()).rejects.toThrow(ConflictException);
    expect(tx.appointment.update).not.toHaveBeenCalled();
  });
  it('cancels without any inventory operation and returns matching retries', async () => {
    const closed = {
      ...row,
      status: 'CANCELLED',
      closeKey: 'cancel',
      cancellationReason: 'Motivo',
      version: 2,
    };
    tx.appointment.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce(null)
      .mockResolvedValue(closed);
    tx.$queryRaw
      .mockResolvedValueOnce(identity)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ now: new Date(start.getTime() - 1) }]);
    const cancel = () =>
      service.close(actor, row.id, 'cancel', { version: 1, reason: 'Motivo' });
    const receipt = await cancel();
    expect(receipt.status).toBe('CANCELLED');
    expect(await cancel()).toEqual(receipt);
    expect(tx.appointment.update).toHaveBeenCalledTimes(1);
    expect(stock.recordServiceUsage).not.toHaveBeenCalled();
  });
  it('does not return a prior completion to an incompatible request', async () => {
    const closed = {
      ...row,
      status: 'COMPLETED',
      closeKey: 'key',
      version: 2,
      movements: [{ id: 'm', productId: 'item', quantity: 2 }],
    };
    tx.appointment.findFirst.mockResolvedValue(closed);
    await expect(complete()).resolves.toMatchObject({ status: 'COMPLETED' });
    await expect(
      service.close(actor, row.id, 'key', { version: 2, materials: [] }),
    ).rejects.toThrow(ConflictException);
    expect(stock.recordServiceUsage).not.toHaveBeenCalled();
  });
});

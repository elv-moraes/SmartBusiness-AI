import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { StockMovementType } from '../generated/prisma/enums';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import { StockMovementsService } from './stock-movements.service';
import { ListStockMovementsDto } from './dto/list-stock-movements.dto';

describe('StockMovementsService', () => {
  const actor = { companyId: 'company', sub: 'actor', role: 'OWNER' } as const;
  const tx = {
    $queryRaw: jest.fn(),
    stockMovement: {
      createMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    product: { findFirst: jest.fn() },
  };
  const prisma = {
    withCompanyContext: jest.fn(),
    stockMovement: { createMany: jest.fn(), create: jest.fn() },
  };
  const dto = {
    productId: 'product',
    type: StockMovementType.ENTRY,
    quantity: 5,
    note: ' note ',
  };
  const movement = {
    id: 'movement',
    companyId: 'company',
    ...dto,
    note: 'note',
    previousQuantity: 0,
    newQuantity: 5,
    idempotencyKey: 'key',
    createdByUserId: 'actor',
  };
  let service: StockMovementsService;
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withCompanyContext.mockImplementation(
      (_company: string, callback: (client: typeof tx) => unknown) =>
        callback(tx),
    );
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: actor.sub, role: actor.role }])
      .mockResolvedValueOnce([{ locked: 1 }])
      .mockResolvedValue([{ newQuantity: 5 }]);
    tx.stockMovement.findFirst.mockResolvedValue(null);
    tx.stockMovement.create.mockResolvedValue(movement);
    tx.product.findFirst.mockResolvedValue({ id: 'product' });
    service = new StockMovementsService(prisma as unknown as PrismaService);
  });
  it.each([
    StockMovementType.ENTRY,
    StockMovementType.ADJUSTMENT_IN,
    StockMovementType.RETURN,
  ])(
    '%s increments and records both balances in the same transaction',
    async (type) => {
      await service.create(actor, 'key', { ...dto, type });
      expect(prisma.withCompanyContext).toHaveBeenCalledWith(
        'company',
        expect.any(Function),
        { isolationLevel: 'ReadCommitted' },
      );
      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: {
          companyId: 'company',
          productId: 'product',
          type,
          quantity: 5,
          previousQuantity: 0,
          newQuantity: 5,
          note: 'note',
          idempotencyKey: 'key',
          createdByUserId: 'actor',
        },
      });
      expect(prisma.stockMovement.create).not.toHaveBeenCalled();
    },
  );
  it.each([StockMovementType.ADJUSTMENT_OUT, StockMovementType.LOSS])(
    '%s decrements atomically without changing metadata version',
    async (type) => {
      await service.create(actor, 'key', { ...dto, type });
      const [strings, ...params] = tx.$queryRaw.mock.calls[2] as [
        TemplateStringsArray,
        ...unknown[],
      ];
      expect(strings.join('?')).toContain('stock_quantity = stock_quantity +');
      expect(strings.join('?')).not.toContain('version');
      expect(params).toEqual([-5, 'product', 'company', false, 5, 2147483647]);
      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          previousQuantity: 10,
          newQuantity: 5,
        }) as unknown,
      });
    },
  );
  it('locks the tenant/key before checking a replay', async () => {
    await service.create(actor, 'key', dto);
    const [strings, key] = tx.$queryRaw.mock.calls[1] as [
      TemplateStringsArray,
      string,
    ];
    expect(strings.join('?')).toContain('pg_advisory_xact_lock');
    expect(key).toBe('company:key');
    expect(tx.stockMovement.findFirst).toHaveBeenCalledWith({
      where: { companyId: 'company', idempotencyKey: 'key' },
    });
    expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
      tx.stockMovement.findFirst.mock.invocationCallOrder[0],
    );
  });
  it('replays normalized commands without updating stock or author', async () => {
    tx.$queryRaw
      .mockReset()
      .mockResolvedValueOnce([{ id: 'another-actor', role: actor.role }])
      .mockResolvedValueOnce([{ locked: 1 }]);
    tx.stockMovement.findFirst.mockResolvedValue(movement);
    expect(
      await service.create({ ...actor, sub: 'another-actor' }, 'key', dto),
    ).toEqual(movement);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
  it.each([
    { quantity: 6 },
    { productId: 'other' },
    { type: StockMovementType.LOSS },
    { note: 'other' },
  ])('rejects changed command %j', async (change) => {
    tx.stockMovement.findFirst.mockResolvedValue(movement);
    await expect(
      service.create(actor, 'key', { ...dto, ...change }),
    ).rejects.toThrow(ConflictException);
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
  it('returns 404 for foreign/missing product', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    tx.product.findFirst.mockResolvedValue(null);
    await expect(service.create(actor, 'key', dto)).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.product.findFirst).toHaveBeenCalledWith({
      where: { id: 'product', companyId: 'company' },
      select: { id: true },
    });
  });
  it.each([StockMovementType.ENTRY, StockMovementType.LOSS])(
    'returns domain conflict for unavailable balance/capacity on %s',
    async (type) => {
      tx.$queryRaw.mockResolvedValue([]);
      await expect(
        service.create(actor, 'key', { ...dto, type }),
      ).rejects.toThrow(ConflictException);
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    },
  );
  it('propagates ledger failure through transaction rather than swallowing it', async () => {
    const failure = new Error('insert failed');
    tx.stockMovement.create.mockRejectedValue(failure);
    await expect(service.create(actor, 'key', dto)).rejects.toBe(failure);
  });
  it('scopes reads to company and handles missing movement', async () => {
    await expect(service.findOne('id', actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.stockMovement.findFirst).toHaveBeenCalledWith({
      where: { id: 'id', companyId: 'company' },
    });
  });
  it('paginates deterministically with tenant, product, type and dates', async () => {
    tx.stockMovement.findMany.mockResolvedValue([movement]);
    tx.stockMovement.count.mockResolvedValue(3);
    const query = Object.assign(new ListStockMovementsDto(), {
      page: 2,
      limit: 2,
      productId: 'product',
      type: StockMovementType.ENTRY,
      startDate: '2026-01-01T00:00:00Z',
      endDate: '2026-12-31T23:59:59Z',
    });
    const where = {
      companyId: 'company',
      productId: 'product',
      type: StockMovementType.ENTRY,
      createdAt: {
        gte: new Date(query.startDate),
        lte: new Date(query.endDate),
      },
    };
    expect((await service.findAll(actor, query)).meta).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(tx.stockMovement.findMany).toHaveBeenCalledWith({
      where,
      skip: 2,
      take: 2,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    expect(tx.stockMovement.count).toHaveBeenCalledWith({ where });
  });
  it('rejects inverted date interval before querying', () => {
    expect(() =>
      service.findAll(
        actor,
        Object.assign(new ListStockMovementsDto(), {
          startDate: '2026-02-01T00:00:00Z',
          endDate: '2026-01-01T00:00:00Z',
        }),
      ),
    ).toThrow(BadRequestException);
    expect(prisma.withCompanyContext).not.toHaveBeenCalled();
  });

  it('debits only active materials in sorted order and records the appointment reference', async () => {
    tx.$queryRaw
      .mockReset()
      .mockResolvedValue({})
      .mockResolvedValueOnce([{ newQuantity: 2 }])
      .mockResolvedValueOnce([{ newQuantity: 5 }]);
    await service.recordServiceUsage(
      tx as unknown as PrismaTransactionClient,
      'company',
      'actor',
      'visit',
      [
        { productId: 'b', quantity: 2 },
        { productId: 'a', quantity: 1 },
      ],
    );
    const params = tx.$queryRaw.mock.calls[0] as unknown[];
    expect(params.slice(1)).toEqual([-1, 'a', 'company', true, 1, 2147483647]);
    expect(tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          companyId: 'company',
          appointmentId: 'visit',
          type: 'SERVICE_USAGE',
          createdByUserId: 'actor',
          productId: 'a',
          quantity: 1,
          previousQuantity: 3,
          newQuantity: 2,
        }),
        expect.objectContaining({
          productId: 'b',
          quantity: 2,
          previousQuantity: 7,
          newQuantity: 5,
        }),
      ],
    });
  });
  it('disallows manual consumption linked to a service', () => {
    expect(() =>
      service.create(actor, 'key', {
        ...dto,
        type: StockMovementType.SERVICE_USAGE,
      }),
    ).toThrow(BadRequestException);
    expect(prisma.withCompanyContext).not.toHaveBeenCalled();
  });
});

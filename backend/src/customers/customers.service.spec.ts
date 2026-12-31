import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { CustomersService } from './customers.service';
import { ListCustomersDto } from './dto/customer.dto';

describe('Customer transactions', () => {
  const actor = { companyId: 'tenant', sub: 'user', role: 'MANAGER' } as const;
  const customer = { id: 'client', name: 'Ana' };
  const listFields = {
    id: true,
    name: true,
    email: true,
    phone: true,
    isActive: true,
    version: true,
  };
  const details = {
    ...listFields,
    notes: true,
    createdAt: true,
    updatedAt: true,
  };
  const tx = {
    $queryRaw: jest.fn(),
    customer: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateManyAndReturn: jest.fn(),
    },
    sale: { aggregate: jest.fn() },
  };
  const withCompanyContext = jest.fn();
  const service = new CustomersService({
    withCompanyContext,
  } as unknown as PrismaService);
  beforeEach(() => {
    jest.resetAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: 'MANAGER' }]);
    withCompanyContext.mockImplementation(
      (_id: string, cb: (t: typeof tx) => unknown) => cb(tx),
    );
  });
  it('uses the actor company and explicitly selects allowed fields', async () => {
    const dto = {
      name: customer.name,
      companyId: 'other',
      version: 9,
      isActive: false,
    };
    tx.customer.create.mockResolvedValue(customer);
    await expect(service.create(actor, dto)).resolves.toBe(customer);
    expect(tx.customer.create).toHaveBeenCalledWith({
      data: { name: customer.name, companyId: actor.companyId },
      select: details,
    });
    expect(withCompanyContext).toHaveBeenCalledWith(
      actor.companyId,
      expect.any(Function),
      { isolationLevel: 'ReadCommitted' },
    );
  });
  it('limits the page and count to the same tenant and literal search', async () => {
    const query = {
      ...new ListCustomersDto(),
      page: 2,
      limit: 3,
      search: '100%_\\',
      isActive: false,
    };
    tx.customer.findMany.mockResolvedValue([customer]);
    tx.customer.count.mockResolvedValue(4);
    await expect(service.findAll(actor, query)).resolves.toEqual({
      data: [customer],
      meta: { page: 2, limit: 3, total: 4, totalPages: 2 },
    });
    const where = {
      companyId: actor.companyId,
      name: { contains: '100\\%\\_\\\\', mode: 'insensitive' },
      isActive: false,
    };
    expect(tx.customer.findMany).toHaveBeenCalledWith({
      where,
      select: listFields,
      skip: 3,
      take: 3,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    expect(tx.customer.count).toHaveBeenCalledWith({ where });
    expect(withCompanyContext).toHaveBeenCalledWith(
      actor.companyId,
      expect.any(Function),
      { isolationLevel: 'RepeatableRead' },
    );
  });
  it('keeps monetary precision and counts complete 24-hour intervals since the last purchase', async () => {
    const last = new Date('2026-11-11T12:00:00.000Z');
    const now = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-11-14T11:59:59Z'));
    try {
      tx.customer.findFirst.mockResolvedValue(customer);
      tx.sale.aggregate.mockResolvedValue({
        _sum: { total: new Prisma.Decimal('9007199254740993.10') },
        _count: { _all: 1 },
        _min: { createdAt: last },
        _max: { createdAt: last },
      });
      await expect(service.findOne(actor, customer.id)).resolves.toEqual({
        ...customer,
        purchaseSummary: {
          count: 1,
          total: '9007199254740993.10',
          firstPurchaseAt: last,
          lastPurchaseAt: last,
          averageDaysBetweenPurchases: null,
          daysSinceLastPurchase: 2,
        },
      });
      expect(tx.sale.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            companyId: actor.companyId,
            customerId: customer.id,
            cancellation: { is: null },
          },
        }),
      );
      expect(withCompanyContext).toHaveBeenCalledTimes(1);
    } finally {
      now.mockRestore();
    }
  });
  it('averages the intervals between purchases without rounding partial days early', async () => {
    tx.customer.findFirst.mockResolvedValue(customer);
    tx.sale.aggregate.mockResolvedValue({
      _sum: { total: new Prisma.Decimal('18.00') },
      _count: { _all: 3 },
      _min: { createdAt: new Date('2026-11-11T00:00:00Z') },
      _max: { createdAt: new Date('2026-11-16T12:00:00Z') },
    });
    await expect(service.findOne(actor, customer.id)).resolves.toMatchObject({
      purchaseSummary: { count: 3, averageDaysBetweenPurchases: 2.75 },
    });
  });
  it.each([
    [0, 0],
    [231119999, 2.67],
    [231120000, 2.68],
    [231120001, 2.68],
  ])(
    'rounds the average only once at %i milliseconds between purchases',
    async (intervalMs, expected) => {
      const first = new Date('2026-11-11T00:00:00Z');
      tx.customer.findFirst.mockResolvedValue(customer);
      tx.sale.aggregate.mockResolvedValue({
        _sum: { total: new Prisma.Decimal('18.00') },
        _count: { _all: 3 },
        _min: { createdAt: first },
        _max: { createdAt: new Date(first.getTime() + 2 * intervalMs) },
      });
      await expect(service.findOne(actor, customer.id)).resolves.toMatchObject({
        purchaseSummary: { count: 3, averageDaysBetweenPurchases: expected },
      });
    },
  );

  it('returns an empty summary when no completed sales remain', async () => {
    tx.customer.findFirst.mockResolvedValue(customer);
    tx.sale.aggregate.mockResolvedValue({
      _sum: { total: null },
      _count: { _all: 0 },
      _min: { createdAt: null },
      _max: { createdAt: null },
    });
    await expect(service.findOne(actor, customer.id)).resolves.toMatchObject({
      purchaseSummary: {
        count: 0,
        total: '0.00',
        daysSinceLastPurchase: null,
        averageDaysBetweenPurchases: null,
      },
    });
  });
  it('does not compute purchases outside the tenant', async () => {
    tx.customer.findFirst.mockResolvedValue(null);
    await expect(service.findOne(actor, customer.id)).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.sale.aggregate).not.toHaveBeenCalled();
  });
  it('rejects a version-only update', async () => {
    await expect(
      service.update(actor, customer.id, { version: 1 }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.customer.updateManyAndReturn).not.toHaveBeenCalled();
  });
  it('writes only the requested changes with an atomic version check', async () => {
    tx.customer.updateManyAndReturn.mockResolvedValue([customer]);
    await expect(
      service.update(actor, customer.id, {
        version: 1,
        isActive: false,
        phone: null,
      }),
    ).resolves.toBe(customer);
    expect(tx.customer.updateManyAndReturn).toHaveBeenCalledWith({
      where: { companyId: actor.companyId, id: customer.id, version: 1 },
      data: { version: { increment: 1 }, phone: null, isActive: false },
      select: details,
    });
    expect(tx.customer.findFirst).not.toHaveBeenCalled();
  });
  it.each([
    [customer, ConflictException],
    [null, NotFoundException],
  ] as const)(
    'checks existence only in the same company after a failed edit %#',
    async (existing, exception) => {
      tx.customer.updateManyAndReturn.mockResolvedValue([]);
      tx.customer.findFirst.mockResolvedValue(existing);
      await expect(
        service.update(actor, customer.id, { version: 2, name: 'Bia' }),
      ).rejects.toThrow(exception);
      expect(tx.customer.findFirst).toHaveBeenCalledWith({
        where: { companyId: actor.companyId, id: customer.id },
        select: { id: true },
      });
    },
  );
  it('blocks revoked sessions and downgraded roles before reading or writing', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: actor.sub, role: 'EMPLOYEE' }]);
    await expect(service.findOne(actor, customer.id)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(service.create(actor, { name: 'Ana' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.customer.findFirst).not.toHaveBeenCalled();
    expect(tx.customer.create).not.toHaveBeenCalled();
  });
});

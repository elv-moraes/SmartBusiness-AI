import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { StockMovementsService } from '../stock-movements/stock-movements.service';
import { ListSalesDto } from './dto/sale.dto';
import { SalesService } from './sales.service';

describe('Sales transactions', () => {
  const actor = { companyId: 'tenant', sub: 'actor', role: 'OWNER' } as const;
  const tx = {
    $queryRaw: jest.fn(),
    sale: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    saleItem: { createMany: jest.fn() },
  };
  const withCompanyContext = jest.fn();
  const stock = { recordSaleMovements: jest.fn() };
  const service = new SalesService(
    { withCompanyContext } as unknown as PrismaService,
    stock as unknown as StockMovementsService,
  );
  beforeEach(() => {
    jest.resetAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: 'OWNER' }]);
    withCompanyContext.mockImplementation(
      (_company: string, callback: (t: typeof tx) => unknown) => callback(tx),
    );
  });
  it('locks the command, locks scoped products and propagates failure from the same transaction', async () => {
    const error = new Error('ledger failed');
    const items = [{ productId: 'item', quantity: 1 }];
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: actor.sub, role: 'OWNER' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'item', active: true, price: '1.23', name: 'Item' },
      ]);
    tx.sale.create.mockResolvedValue({ id: 'sale' });
    stock.recordSaleMovements.mockRejectedValue(error);
    await expect(service.create(actor, 'key', { items })).rejects.toBe(error);
    expect(withCompanyContext).toHaveBeenCalledTimes(1);
    expect(withCompanyContext).toHaveBeenCalledWith(
      'tenant',
      expect.any(Function),
      { isolationLevel: 'ReadCommitted' },
    );
    expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
      tx.sale.findFirst.mock.invocationCallOrder[0],
    );
    expect(tx.sale.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: 'tenant', idempotencyKey: 'key' },
      }),
    );
    expect(stock.recordSaleMovements).toHaveBeenCalledWith(
      tx,
      'tenant',
      'actor',
      'sale',
      'SALE',
      items,
    );
  });
  it('rechecks management rights before an appointment replay or filter', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: 'EMPLOYEE' }]);
    await expect(
      service.billAppointment(actor, 'booking', 'key', {}),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.findAll(actor, { appointmentId: 'booking', page: 1, limit: 20 }),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.sale.findFirst).not.toHaveBeenCalled();
    expect(tx.sale.findMany).not.toHaveBeenCalled();
  });

  it('uses the locked terms and never requests a second stock debit', async () => {
    const error = new Error('receipt failed');
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: actor.sub, role: 'OWNER' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { customerId: 'customer', status: 'COMPLETED', price: '9.99' },
      ]);
    tx.sale.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(error);
    tx.sale.create.mockResolvedValue({ id: 'sale' });
    await expect(
      service.billAppointment(actor, 'booking', 'key', { discount: '0.99' }),
    ).rejects.toBe(error);
    expect(tx.sale.create).toHaveBeenCalledWith({
      data: {
        companyId: 'tenant',
        customerId: 'customer',
        appointmentId: 'booking',
        createdByUserId: 'actor',
        subtotal: '9.99',
        discount: '0.99',
        total: '9.00',
        idempotencyKey: 'key',
      },
      select: { id: true },
    });
    expect(withCompanyContext).toHaveBeenCalledTimes(1);
    expect(tx.saleItem.createMany).not.toHaveBeenCalled();
    expect(stock.recordSaleMovements).not.toHaveBeenCalled();
  });
  it('checks current permissions before cancellation or replay', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: actor.sub, role: 'EMPLOYEE' }]);
    await expect(
      service.cancel(actor, 'sale', 'key', {
        reason: 'Erro',
        returnedItems: [],
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(withCompanyContext).toHaveBeenCalledWith(
      'tenant',
      expect.any(Function),
      { isolationLevel: 'ReadCommitted' },
    );
    expect(tx.sale.findFirst).not.toHaveBeenCalled();
    expect(stock.recordSaleMovements).not.toHaveBeenCalled();
  });
  it('does not read data for a missing or inactive actor', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.findAll(actor, new ListSalesDto())).rejects.toThrow(
      UnauthorizedException,
    );
    expect(tx.sale.findMany).not.toHaveBeenCalled();
  });
  it('scopes details by company', async () => {
    await expect(service.findOne(actor, 'id')).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.sale.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 'tenant', id: 'id' } }),
    );
  });
  it('rejects an inverted interval before opening the transaction', () => {
    expect(() =>
      service.findAll(actor, {
        page: 1,
        limit: 20,
        startDate: '2026-01-02T00:00:00Z',
        endDate: '2026-01-01T00:00:00Z',
      }),
    ).toThrow(BadRequestException);
    expect(withCompanyContext).not.toHaveBeenCalled();
  });
  it('uses one snapshot for results and count', async () => {
    tx.sale.findMany.mockResolvedValue([]);
    tx.sale.count.mockResolvedValue(0);
    await expect(service.findAll(actor, new ListSalesDto())).resolves.toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
    });
    expect(withCompanyContext).toHaveBeenCalledWith(
      'tenant',
      expect.any(Function),
      { isolationLevel: 'RepeatableRead' },
    );
  });
});

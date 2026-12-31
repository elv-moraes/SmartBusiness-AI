import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateSaleDto, CancelSaleDto, ListSalesDto } from './sale.dto';

describe('Sales input', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const line = {
    productId: '550e8400-e29b-41d4-a716-446655440000',
    quantity: 1,
  };
  const create = (v: unknown) =>
    pipe.transform(v, { type: 'body', metatype: CreateSaleDto });
  const cancel = (v: unknown) =>
    pipe.transform(v, { type: 'body', metatype: CancelSaleDto });
  const list = (v: unknown) =>
    pipe.transform(v, { type: 'query', metatype: ListSalesDto });
  it.each([
    {},
    { items: null },
    { items: [] },
    { items: [null] },
    { items: [[line]] },
    { items: Array(101).fill(line) },
    { items: [{ ...line, productId: 'bad' }] },
    { items: [{ ...line, unitPrice: '0.01' }] },
    { items: [{ ...line, companyId: line.productId }] },
    { items: [line], customerId: null },
    { items: [line], customerId: 'invalid' },
    { items: [line], customerId: [line.productId] },
    { items: [line], total: '0.00' },
    { items: [line], createdByUserId: line.productId },
    { items: [line], status: 'COMPLETED' },
  ])('rejects malformed carts and protected fields %#', async (v) => {
    await expect(create(v)).rejects.toThrow(BadRequestException);
  });
  it.each([0, -1, 0.5, 2147483648, '1', null])(
    'rejects quantity %j',
    async (quantity) => {
      await expect(create({ items: [{ ...line, quantity }] })).rejects.toThrow(
        BadRequestException,
      );
    },
  );
  it.each([null, 1, '-1', '0.001', ' 1', '00.50', '1e2', '9'.repeat(23)])(
    'rejects discount %j',
    async (discount) => {
      await expect(create({ items: [line], discount })).rejects.toThrow(
        BadRequestException,
      );
    },
  );
  it('distinguishes explicit zero returns from missing confirmation and trims the reason', async () => {
    await expect(
      cancel({ reason: '  Defeito  ', returnedItems: [] }),
    ).resolves.toMatchObject({ reason: 'Defeito', returnedItems: [] });
    await expect(cancel({ reason: 'Defeito' })).rejects.toThrow(
      BadRequestException,
    );
  });
  it.each([' ', null, 'x'.repeat(501), 'x\0y'])(
    'rejects invalid cancellation reason %#',
    async (reason) => {
      await expect(cancel({ reason, returnedItems: [] })).rejects.toThrow(
        BadRequestException,
      );
    },
  );
  it.each([
    { limit: '101' },
    { status: 'OPEN' },
    { customerId: '' },
    { customerId: 'invalid' },
    { customerId: [line.productId, line.productId] },
    { page: '0' },
    { companyId: line.productId },
    { startDate: '2026-02-30T00:00:00Z' },
    { endDate: '2026-12-01' },
  ])('rejects list filter %j', async (v) => {
    await expect(list(v)).rejects.toThrow(BadRequestException);
  });
  it('uses the standard pagination defaults', async () => {
    await expect(list({})).resolves.toMatchObject({ page: 1, limit: 20 });
  });
});

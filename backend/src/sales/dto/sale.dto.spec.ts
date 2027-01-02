import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  BillAppointmentDto,
  CreateSaleDto,
  CancelSaleDto,
  ListSalesDto,
} from './sale.dto';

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
  const bill = (v: unknown) =>
    pipe.transform(v, { type: 'body', metatype: BillAppointmentDto });
  const cancel = (v: unknown) =>
    pipe.transform(v, { type: 'body', metatype: CancelSaleDto });
  const list = (v: unknown) =>
    pipe.transform(v, { type: 'query', metatype: ListSalesDto });
  it('accepts service alone or an explicit selection of materials', async () => {
    await expect(bill({})).resolves.toBeInstanceOf(BillAppointmentDto);
    await expect(
      bill({
        materialProductIds: [line.productId.toUpperCase()],
        discount: '0.01',
      }),
    ).resolves.toMatchObject({
      materialProductIds: [line.productId],
      discount: '0.01',
    });
    await expect(
      list({ appointmentId: line.productId }),
    ).resolves.toMatchObject({ appointmentId: line.productId });
  });
  it.each([
    { materialProductIds: null },
    { materialProductIds: line.productId },
    { materialProductIds: [line.productId, line.productId.toUpperCase()] },
    { materialProductIds: Array(101).fill(line.productId) },
    { materialProductIds: [line] },
    { materialProductIds: ['bad'] },
    { materialProductIds: [null] },
    { discount: null },
    { discount: '0.001' },
    { discount: 3 },
    { companyId: line.productId },
    { customerId: line.productId },
    { appointmentId: line.productId },
    { serviceId: line.productId },
    { price: '0.01' },
    { items: [line] },
    { total: '0.00' },
  ])('rejects malformed or client-supplied billing terms %#', async (value) => {
    await expect(bill(value)).rejects.toThrow(BadRequestException);
  });
  it.each([
    {},
    { items: [line], appointmentId: line.productId },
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
  it('accepts exactly 500 Unicode code points after trimming', async () => {
    const reason = '😀'.repeat(498) + '⚙\uFE0F';
    await expect(
      cancel({ reason: ' ' + reason + ' ', returnedItems: [] }),
    ).resolves.toMatchObject({ reason });
  });
  it.each([
    ' ',
    null,
    'x'.repeat(501),
    'x\0y',
    'x\ud800y',
    'x\udc00y',
    'x'.repeat(499) + '⚙\uFE0F',
    '😀',
  ])('rejects invalid cancellation reason %#', async (reason) => {
    await expect(cancel({ reason, returnedItems: [] })).rejects.toThrow(
      BadRequestException,
    );
  });
  it.each([
    { limit: '101' },
    { status: 'OPEN' },
    { appointmentId: '' },
    { appointmentId: [line.productId] },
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

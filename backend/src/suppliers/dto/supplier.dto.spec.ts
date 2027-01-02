import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  CreateSupplierDto,
  ListSupplierProductsDto,
  ListSuppliersDto,
  UpdateSupplierDto,
} from './supplier.dto';

describe('Supplier input', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const id = 'abcd1234-abcd-4def-8aaa-abcd12345678';
  const create = (body: unknown) =>
    pipe.transform(body, { type: 'body', metatype: CreateSupplierDto });
  const edit = (body: unknown) =>
    pipe.transform(body, { type: 'body', metatype: UpdateSupplierDto });
  const list = (query: unknown) =>
    pipe.transform(query, { type: 'query', metatype: ListSuppliersDto });
  const products = (query: unknown) =>
    pipe.transform(query, { type: 'query', metatype: ListSupplierProductsDto });

  it('accepts a name alone or normalized contacts and product ids', async () => {
    await expect(create({ name: '  Peças  ' })).resolves.toMatchObject({
      name: 'Peças',
    });
    await expect(
      create({
        name: ' Loja ',
        contactName: ' Lia ',
        email: ' LOJA@EXAMPLE.TEST ',
        phone: ' +55 (85) 99999-1111 ',
        notes: ' Setor B ',
        productIds: [id.toUpperCase()],
      }),
    ).resolves.toMatchObject({
      name: 'Loja',
      contactName: 'Lia',
      email: 'loja@example.test',
      phone: '+55 (85) 99999-1111',
      notes: 'Setor B',
      productIds: [id],
    });
    await expect(
      create({ name: 'Loja', productIds: [] }),
    ).resolves.toMatchObject({ productIds: [] });
  });

  it('allows clearing optional fields and normalizes ids in both directions', async () => {
    const fields = {
      contactName: null,
      email: null,
      phone: null,
      notes: null,
      version: 3,
      isActive: false,
    };
    await expect(edit(fields)).resolves.toMatchObject(fields);
    await expect(
      edit({ version: 1, removeProductIds: [id.toUpperCase()] }),
    ).resolves.toMatchObject({ removeProductIds: [id] });
    await expect(
      edit({ version: 1, addProductIds: [id.toUpperCase()] }),
    ).resolves.toMatchObject({ addProductIds: [id] });
  });

  it.each([
    { name: ' ' },
    { name: 'A' },
    { name: null },
    { name: 'abc\0def' },
    { name: 'a'.repeat(121) },
    { contactName: '  ' },
    { contactName: 3 },
    { contactName: 'A\nB' },
    { contactName: 'a'.repeat(119) + '✈️' },
    { email: 'inválido' },
    { email: 'a\ud800@example.test' },
    { phone: '123' },
    { notes: '\0' },
    { companyId: id },
    { version: 1 },
    { isActive: false },
    { addProductIds: [id] },
    { stockQuantity: 1 },
  ])('rejects invalid or reserved fields on creation %#', async (fields) => {
    await expect(create({ name: 'Distribuidora', ...fields })).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each(['productIds', 'addProductIds', 'removeProductIds'])(
    'accepts 100 ids in %s and reports only the size error for oversized batches',
    async (key) => {
      const submit = (ids: string[]) =>
        key === 'productIds'
          ? create({ name: 'Loja', productIds: ids })
          : edit({ version: 1, [key]: ids });
      const ids = Array.from({ length: 100 }, () => randomUUID());
      await expect(submit(ids)).resolves.toMatchObject({ [key]: ids });

      const invalid = [...ids.slice(0, 98), ids[0], 'invalid'];
      await expect(submit(invalid)).rejects.toThrow(BadRequestException);
      await expect(submit([...invalid, id])).rejects.toMatchObject({
        response: { message: [expect.stringContaining('100')] },
      });
    },
  );

  it.each([
    { ids: null },
    { ids: id },
    { ids: {} },
    { ids: [1] },
    { ids: [null] },
    { ids: [{}] },
    { ids: ['invalido'] },
    { ids: [id, id.toUpperCase()] },
    { ids: Array.from({ length: 101 }, () => randomUUID()) },
  ])('requires a bounded list of distinct UUIDs %#', async ({ ids }) => {
    await expect(create({ name: 'Loja', productIds: ids })).rejects.toThrow(
      BadRequestException,
    );
    await expect(edit({ version: 1, removeProductIds: ids })).rejects.toThrow(
      BadRequestException,
    );
    await expect(edit({ version: 1, addProductIds: ids })).rejects.toThrow(
      BadRequestException,
    );
  });
  it.each([
    { name: 'Loja' },
    { version: 0 },
    { version: '1' },
    { version: 1.5 },
    { version: 2147483647 },
    { version: 1, name: null },
    { version: 1, isActive: null },
    { version: 1, contactName: '\udc00' },
    { version: 1, productIds: [] },
    { version: 1, companyId: id },
    { version: 1, removeProductIds: [] },
    { version: 1, addProductIds: [] },
  ])('rejects invalid patches %#', async (body) => {
    await expect(edit(body)).rejects.toThrow(BadRequestException);
  });
  it('parses only explicit filters and supplies pagination defaults', async () => {
    await expect(
      list({ isActive: 'false', search: ' Ana ', productId: id }),
    ).resolves.toMatchObject({
      page: 1,
      limit: 20,
      search: 'Ana',
      isActive: false,
      productId: id,
    });
    await expect(
      products({ page: '2', limit: '100', lowStockOnly: 'true' }),
    ).resolves.toMatchObject({ page: 2, limit: 100, lowStockOnly: true });
    await expect(products({ lowStockOnly: 'false' })).resolves.toMatchObject({
      lowStockOnly: false,
    });
    await expect(products({ lowStockOnly: 'yes' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(list({ productId: '1' })).rejects.toThrow(BadRequestException);
  });
  it.each([
    { companyId: id },
    { page: 0 },
    { limit: '101' },
    { isActive: '0' },
    { search: ' ' },
    { search: '\ud800' },
  ])('rejects unsafe or malformed filters %#', async (query) => {
    await expect(list(query)).rejects.toThrow(BadRequestException);
    await expect(products(query)).rejects.toThrow(BadRequestException);
  });
});

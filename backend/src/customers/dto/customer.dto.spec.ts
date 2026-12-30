import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  CreateCustomerDto,
  ListCustomersDto,
  UpdateCustomerDto,
} from './customer.dto';

describe('Customer input', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const create = (body: unknown) =>
    pipe.transform(body, { type: 'body', metatype: CreateCustomerDto });
  const update = (body: unknown) =>
    pipe.transform(body, { type: 'body', metatype: UpdateCustomerDto });
  const list = (query: unknown) =>
    pipe.transform(query, { type: 'query', metatype: ListCustomersDto });

  it('accepts just a name and normalizes optional contact details', async () => {
    await expect(create({ name: '  Lúcia  ' })).resolves.toMatchObject({
      name: 'Lúcia',
    });
    await expect(
      create({
        name: ' Ana Silva ',
        email: ' Contato@EXAMPLE.TEST ',
        phone: ' +55 (85) 99999-0000 ',
        notes: '  Retirar na loja\nà tarde. ',
      }),
    ).resolves.toMatchObject({
      name: 'Ana Silva',
      email: 'contato@example.test',
      phone: '+55 (85) 99999-0000',
      notes: 'Retirar na loja\nà tarde.',
    });
  });

  it.each([
    {},
    { name: null },
    { name: 4 },
    { name: ' A ' },
    { name: 'a'.repeat(121) },
    { name: 'Ana\nSilva' },
    ...[
      { email: 'invalido' },
      { email: '"ana silva"@example.test' },
      { email: 1 },
      { phone: '123456' },
      { phone: '1'.repeat(16) },
      { phone: 12345678 },
      { phone: '123a45678' },
      { notes: '   ' },
      { notes: 'a\0b' },
      { notes: 'a'.repeat(1001) },
      { notes: [] },
      { companyId: 'other' },
      { id: 'client' },
      { version: 2 },
      { isActive: false },
    ].map((fields) => ({ name: 'Ana', ...fields })),
  ])('rejects invalid or reserved fields on create %#', async (body) => {
    await expect(create(body)).rejects.toThrow(BadRequestException);
  });

  it('allows clearing contact and notes independently of activation', async () => {
    const body = {
      version: 1,
      email: null,
      phone: null,
      notes: null,
      isActive: false,
    };
    await expect(update(body)).resolves.toMatchObject(body);
  });
  it.each([
    { name: 'Outra' },
    { version: 0 },
    { version: 1.5 },
    { version: 2147483647 },
    { version: '1' },
    { version: 1, name: null },
    { version: 1, isActive: null },
    { version: 1, isActive: 'false' },
    { version: 1, companyId: 'other' },
  ])('rejects invalid patch %#', async (body) => {
    await expect(update(body)).rejects.toThrow(BadRequestException);
  });

  it('parses active and inactive filters and uses pagination defaults', async () => {
    await expect(list({})).resolves.toMatchObject({ page: 1, limit: 20 });
    await expect(list({ isActive: 'true' })).resolves.toMatchObject({
      isActive: true,
    });
    await expect(
      list({ isActive: 'false', page: '2', limit: '100', search: ' Ana ' }),
    ).resolves.toMatchObject({
      isActive: false,
      page: 2,
      limit: 100,
      search: 'Ana',
    });
  });
  it.each([
    { limit: '101' },
    { page: '0' },
    { search: ' ' },
    { isActive: '0' },
    { isActive: ['true', 'false'] },
    { companyId: 'other' },
  ])('rejects invalid list query %#', async (query) => {
    await expect(list(query)).rejects.toThrow(BadRequestException);
  });
});

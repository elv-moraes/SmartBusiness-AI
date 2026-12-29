import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ListStockAlertsDto } from './list-stock-alerts.dto';

describe('ListStockAlertsDto', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const parse = (query: object) =>
    pipe.transform(query, { type: 'query', metatype: ListStockAlertsDto });

  it('uses the catalog pagination defaults', async () => {
    await expect(parse({})).resolves.toMatchObject({ page: 1, limit: 20 });
  });

  it.each(['LOW_STOCK', 'OUT_OF_STOCK'])(
    'accepts %s and a category',
    async (status) => {
      const categoryId = '550e8400-e29b-41d4-a716-446655440000';
      await expect(
        parse({ page: '2', limit: '100', status, categoryId }),
      ).resolves.toMatchObject({ page: 2, limit: 100, status, categoryId });
    },
  );

  it.each([
    { page: '0' },
    { page: '21474837' },
    { page: '1.5' },
    { page: '1e2' },
    { limit: '0' },
    { limit: '101' },
    { limit: ['1', '2'] },
    { status: 'NORMAL' },
    { status: ['LOW_STOCK', 'OUT_OF_STOCK'] },
    { categoryId: 'invalid' },
    { companyId: '550e8400-e29b-41d4-a716-446655440000' },
    { isActive: 'false' },
  ])('rejects %j', async (query) => {
    await expect(parse(query)).rejects.toThrow(BadRequestException);
  });
});

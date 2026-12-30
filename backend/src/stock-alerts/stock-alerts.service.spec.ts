import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { StockAlertsService } from './stock-alerts.service';

describe('StockAlertsService', () => {
  const actor = { companyId: 'company', sub: 'actor', role: 'OWNER' } as const;
  const minimum = Symbol('Product.minimumStock');
  const product = {
    fields: { minimumStock: minimum },
    findMany: jest.fn(),
    count: jest.fn(),
  };
  const tx = {
    product,
    $queryRaw: jest
      .fn()
      .mockResolvedValue([{ id: actor.sub, role: actor.role }]),
  };
  const withCompanyContext = jest.fn(
    (_company: string, run: (client: typeof tx) => Promise<unknown>) => run(tx),
  );
  let service: StockAlertsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    product.findMany.mockResolvedValue([]);
    product.count.mockResolvedValue(0);
    const module = await Test.createTestingModule({
      providers: [
        StockAlertsService,
        { provide: PrismaService, useValue: { withCompanyContext } },
      ],
    }).compile();
    service = module.get(StockAlertsService);
  });

  it.each([
    { status: undefined, quantity: { lte: minimum } },
    { status: 'LOW_STOCK' as const, quantity: { lte: minimum, gt: 0 } },
    { status: 'OUT_OF_STOCK' as const, quantity: 0 },
  ])(
    'uses the same tenant, filters and snapshot for page and count ($status)',
    async ({ status, quantity }) => {
      await service.findAll(actor, {
        page: 3,
        limit: 5,
        status,
        categoryId: 'category',
      });
      expect(withCompanyContext).toHaveBeenCalledTimes(1);
      expect(withCompanyContext).toHaveBeenCalledWith(
        'company',
        expect.any(Function),
        {
          isolationLevel: 'RepeatableRead',
        },
      );
      const where = {
        companyId: 'company',
        categoryId: 'category',
        isActive: true,
        minimumStock: { gt: 0 },
        stockQuantity: quantity,
      };
      expect(product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where,
          skip: 10,
          take: 5,
          orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        }),
      );
      expect(product.count).toHaveBeenCalledWith({ where });
    },
  );

  it('shows the gap to each minimum, including zero at the threshold', async () => {
    product.findMany.mockResolvedValue([
      { id: 'sold-out', stockQuantity: 0, minimumStock: 7 },
      { id: 'coffee', stockQuantity: 3, minimumStock: 5 },
      { id: 'tea', stockQuantity: 4, minimumStock: 4 },
    ]);
    product.count.mockResolvedValue(3);
    const result = await service.findAll(actor, { page: 1, limit: 20 });
    expect(result.data).toMatchObject([
      { productId: 'sold-out', shortfall: 7, status: 'OUT_OF_STOCK' },
      { productId: 'coffee', shortfall: 2, status: 'LOW_STOCK' },
      { productId: 'tea', shortfall: 0, status: 'LOW_STOCK' },
    ]);
  });

  it('keeps the filtered total for a page past the last result', async () => {
    product.count.mockResolvedValue(21);
    await expect(
      service.findAll(actor, { page: 3, limit: 20 }),
    ).resolves.toEqual({
      data: [],
      meta: { page: 3, limit: 20, total: 21, totalPages: 2 },
    });
  });
});

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { ListSupplierProductsDto, ListSuppliersDto } from './dto/supplier.dto';
import { SuppliersService } from './suppliers.service';

describe('SuppliersService', () => {
  const actor = {
    sub: 'manager',
    role: 'MANAGER',
    companyId: 'tenant',
  } as const;
  const { companyId } = actor;
  const supplier = { id: 's', isActive: true, version: 2 };
  const listFields = {
    id: true,
    name: true,
    contactName: true,
    email: true,
    phone: true,
    version: true,
    isActive: true,
  };
  const detailFields = {
    ...listFields,
    notes: true,
    createdAt: true,
    updatedAt: true,
  };
  const tx = {
    $queryRaw: jest.fn(),
    supplier: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateManyAndReturn: jest.fn(),
    },
    supplierProduct: { createMany: jest.fn(), deleteMany: jest.fn() },
    product: {
      fields: { minimumStock: Symbol('minimum') },
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };
  const withCompanyContext = jest.fn();
  const service = new SuppliersService({
    withCompanyContext,
  } as unknown as PrismaService);
  const role = [{ id: actor.sub, role: actor.role }];
  beforeEach(() => {
    jest.resetAllMocks();
    withCompanyContext.mockImplementation(
      (_id: string, run: (t: typeof tx) => unknown) => run(tx),
    );
    tx.$queryRaw.mockResolvedValue(role);
    tx.supplier.create.mockResolvedValue(supplier);
    tx.supplier.findFirst.mockResolvedValue(supplier);
    tx.supplier.updateManyAndReturn.mockResolvedValue([supplier]);
    tx.supplierProduct.createMany.mockResolvedValue({ count: 1 });
    tx.supplierProduct.deleteMany.mockResolvedValue({ count: 1 });
  });

  it('writes only allowed contact fields for the authenticated company', async () => {
    const input = {
      name: 'Loja',
      email: 'a@example.test',
      companyId: 'foreign',
      isActive: false,
      version: 9,
      id: 'forged',
    };
    await expect(service.create(actor, input)).resolves.toBe(supplier);
    expect(tx.supplier.create).toHaveBeenCalledWith({
      data: { companyId, name: input.name, email: input.email },
      select: detailFields,
    });
    expect(tx.supplierProduct.createMany).not.toHaveBeenCalled();
    expect(withCompanyContext).toHaveBeenCalledWith(
      companyId,
      expect.any(Function),
      { isolationLevel: 'ReadCommitted' },
    );
  });

  it('checks the product in a parameterized locking query before linking it', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce(role)
      .mockResolvedValueOnce([{ active: true }]);
    await service.create(actor, { name: 'Loja', productIds: ['part'] });
    const [strings, tenant, ids] = tx.$queryRaw.mock.calls[1] as [
      TemplateStringsArray,
      string,
      { values: string[] },
    ];
    expect(strings.join('?')).toMatch(/ORDER BY id FOR SHARE/);
    expect(tenant).toBe(companyId);
    expect(ids.values).toEqual(['part']);
    expect(tx.supplierProduct.createMany).toHaveBeenCalledWith({
      data: [{ companyId, supplierId: 's', productId: 'part' }],
      skipDuplicates: true,
    });
  });

  it('keeps the relation, literal search and count in the same snapshot', async () => {
    tx.supplier.findMany.mockResolvedValue([supplier]);
    tx.supplier.count.mockResolvedValue(4);
    const result = await service.findAll(actor, {
      page: 2,
      limit: 3,
      isActive: true,
      productId: 'p',
      search: 'a%_\\',
    });
    const where = {
      companyId,
      isActive: true,
      name: { contains: 'a\\%\\_\\\\', mode: 'insensitive' },
      supplierProducts: { some: { companyId, productId: 'p' } },
    };
    expect(tx.supplier.count).toHaveBeenCalledWith({ where });
    expect(tx.supplier.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        skip: 3,
        take: 3,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: listFields,
      }),
    );
    expect(result).toEqual({
      data: [supplier],
      meta: { page: 2, limit: 3, total: 4, totalPages: 2 },
    });
    expect(withCompanyContext).toHaveBeenCalledWith(
      companyId,
      expect.any(Function),
      { isolationLevel: 'RepeatableRead' },
    );
  });

  it('reads a single tenant-scoped supplier including private notes', async () => {
    await expect(service.findOne(actor, 's')).resolves.toBe(supplier);
    expect(tx.supplier.findFirst).toHaveBeenCalledWith({
      where: { id: 's', companyId },
      select: detailFields,
    });
  });
  it('returns 404 before listing products for an absent or foreign supplier', async () => {
    tx.supplier.findFirst.mockResolvedValue(null);
    await expect(service.findOne(actor, 'x')).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.products(actor, 'x', new ListSupplierProductsDto()),
    ).rejects.toThrow(NotFoundException);
    expect(tx.product.findMany).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'scopes products and applies stock-alert semantics when requested (%s)',
    async (lowStockOnly) => {
      tx.product.findMany.mockResolvedValue([]);
      tx.product.count.mockResolvedValue(0);
      const result = await service.products(actor, 's', {
        page: 3,
        limit: 20,
        lowStockOnly,
        isActive: true,
      });
      const where = {
        companyId,
        isActive: true,
        supplierProducts: { some: { supplierId: 's', companyId } },
        ...(lowStockOnly
          ? {
              minimumStock: { gt: 0 },
              stockQuantity: { lte: tx.product.fields.minimumStock },
            }
          : {}),
      };
      expect(tx.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where, take: 20, skip: 40 }),
      );
      expect(tx.product.count).toHaveBeenCalledWith({ where });
      expect(result).toEqual({
        supplierVersion: 2,
        data: [],
        meta: { page: 3, limit: 20, total: 0, totalPages: 0 },
      });
    },
  );
  it('rejects incompatible stock filters', async () => {
    await expect(
      service.products(actor, 's', {
        page: 1,
        limit: 20,
        lowStockOnly: true,
        isActive: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('guards additions and removals with one version, retaining explicit nulls', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce(role)
      .mockResolvedValueOnce([{ active: true }]);
    await expect(
      service.update(actor, 's', {
        version: 1,
        contactName: null,
        removeProductIds: ['old'],
        addProductIds: ['new'],
      }),
    ).resolves.toBe(supplier);
    expect(tx.supplier.updateManyAndReturn).toHaveBeenCalledWith({
      where: { id: 's', companyId, version: 1 },
      data: { contactName: null, version: { increment: 1 } },
      select: detailFields,
    });
    expect(tx.supplierProduct.deleteMany).toHaveBeenCalledWith({
      where: { companyId, supplierId: 's', productId: { in: ['old'] } },
    });
    expect(tx.supplierProduct.createMany).toHaveBeenCalledWith({
      data: [{ companyId, supplierId: 's', productId: 'new' }],
      skipDuplicates: true,
    });
    expect(withCompanyContext).toHaveBeenCalledTimes(1);
  });
  it('rejects empty or contradictory changes without advancing the version', async () => {
    await expect(service.update(actor, 's', { version: 1 })).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.update(actor, 's', {
        version: 1,
        addProductIds: ['P'],
        removeProductIds: ['p'],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(tx.supplier.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it.each([
    [null, NotFoundException],
    [supplier, ConflictException],
  ] as const)(
    'distinguishes a missing supplier from a stale edit %#',
    async (current, error) => {
      tx.supplier.updateManyAndReturn.mockResolvedValue([]);
      tx.supplier.findFirst.mockResolvedValue(current);
      await expect(
        service.update(actor, 's', { version: 1, removeProductIds: ['p'] }),
      ).rejects.toThrow(error);
      expect(tx.supplierProduct.deleteMany).not.toHaveBeenCalled();
      expect(tx.supplier.findFirst).toHaveBeenCalledWith({
        where: { id: 's', companyId },
        select: { id: true },
      });
    },
  );
  it('rejects inactive suppliers and missing removals', async () => {
    tx.supplier.updateManyAndReturn.mockResolvedValue([
      { ...supplier, isActive: false },
    ]);
    await expect(
      service.update(actor, 's', { version: 1, addProductIds: ['p'] }),
    ).rejects.toThrow(ConflictException);
    tx.supplierProduct.deleteMany.mockResolvedValue({ count: 0 });
    await expect(
      service.update(actor, 's', { version: 1, removeProductIds: ['p'] }),
    ).rejects.toThrow(NotFoundException);
  });
  it.each([
    { rows: [], error: NotFoundException },
    { rows: [{ active: false }], error: ConflictException },
    { rows: [{ active: true }], error: ConflictException },
  ])(
    'propagates a missing, inactive or already linked product to the transaction %#',
    async ({ rows, error }) => {
      tx.$queryRaw.mockResolvedValueOnce(role).mockResolvedValueOnce(rows);
      tx.supplierProduct.createMany.mockResolvedValue({ count: 0 });
      await expect(
        service.update(actor, 's', { version: 1, addProductIds: ['p'] }),
      ).rejects.toThrow(error);
    },
  );
  it('checks both the current role and the signed role and rejects inactive accounts', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: actor.sub, role: 'EMPLOYEE' }]);
    await expect(
      service.findAll(actor, new ListSuppliersDto()),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.create({ ...actor, role: 'EMPLOYEE' }, { name: 'Loja' }),
    ).rejects.toThrow(ForbiddenException);
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(
      service.update(actor, 's', { version: 1, isActive: false }),
    ).rejects.toThrow(UnauthorizedException);
    expect(tx.supplier.findMany).not.toHaveBeenCalled();
    expect(tx.supplier.create).not.toHaveBeenCalled();
    expect(tx.supplier.updateManyAndReturn).not.toHaveBeenCalled();
  });
});

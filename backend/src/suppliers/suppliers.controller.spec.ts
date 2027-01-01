import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { ListSupplierProductsDto, ListSuppliersDto } from './dto/supplier.dto';
import { SuppliersController } from './suppliers.controller';
import type { SuppliersService } from './suppliers.service';

describe('SuppliersController', () => {
  const req = {
    user: { companyId: 'tenant', sub: 'user', role: 'MANAGER' },
  } as AuthenticatedRequest;
  const suppliers = {
    create: jest.fn(),
    update: jest.fn(),
    findOne: jest.fn(),
    findAll: jest.fn(),
    products: jest.fn(),
  };
  const controller = new SuppliersController(
    suppliers as unknown as SuppliersService,
  );

  it('forwards the signed identity and filters on every read', () => {
    const list = { ...new ListSuppliersDto(), productId: 'part' };
    const items = { ...new ListSupplierProductsDto(), lowStockOnly: true };
    void controller.findAll(req, list);
    void controller.findOne(req, 'supplier');
    void controller.products(req, 'supplier', items);
    expect(suppliers.findAll).toHaveBeenCalledWith(req.user, list);
    expect(suppliers.findOne).toHaveBeenCalledWith(req.user, 'supplier');
    expect(suppliers.products).toHaveBeenCalledWith(
      req.user,
      'supplier',
      items,
    );
  });
  it('keeps the version and changes separate from the signed identity', () => {
    const create = { name: 'Peças', productIds: ['part'] };
    const change = { version: 2, removeProductIds: ['part'] };
    void controller.create(req, create);
    void controller.update(req, 'supplier', change);
    expect(suppliers.create).toHaveBeenCalledWith(req.user, create);
    expect(suppliers.update).toHaveBeenCalledWith(req.user, 'supplier', change);
  });
});

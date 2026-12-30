import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { CustomersController } from './customers.controller';
import type { CustomersService } from './customers.service';
import { ListCustomersDto } from './dto/customer.dto';

describe('CustomersController', () => {
  const service = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const controller = new CustomersController(
    service as unknown as CustomersService,
  );
  const req = {
    user: { companyId: 'company', sub: 'operator', role: 'MANAGER' },
  } as AuthenticatedRequest;
  it('passes the signed actor, scope and version to customer writes', () => {
    const create = { name: 'Ana' },
      update = { version: 1, isActive: false };
    void controller.create(req, create);
    void controller.update(req, 'customer', update);
    expect(service.create).toHaveBeenCalledWith(req.user, create);
    expect(service.update).toHaveBeenCalledWith(req.user, 'customer', update);
  });
  it('passes the signed actor to list and profile reads', () => {
    const filters = new ListCustomersDto();
    void controller.findAll(req, filters);
    void controller.findOne(req, 'customer');
    expect(service.findAll).toHaveBeenCalledWith(req.user, filters);
    expect(service.findOne).toHaveBeenCalledWith(req.user, 'customer');
  });
});

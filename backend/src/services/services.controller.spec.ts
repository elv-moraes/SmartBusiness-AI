import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { ListServicesDto } from './dto/service.dto';
import { ServicesController } from './services.controller';
import type { ServicesService } from './services.service';

describe('ServicesController', () => {
  const req = {
    user: { companyId: 'tenant', sub: 'manager', role: 'MANAGER' },
  } as AuthenticatedRequest;
  const catalog = {
    create: jest.fn(),
    update: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
  };
  const controller = new ServicesController(
    catalog as unknown as ServicesService,
  );

  it('forwards the current identity on catalog reads', () => {
    const query = new ListServicesDto();
    void controller.findAll(req, query);
    void controller.findOne(req, 'item');
    expect(catalog.findAll).toHaveBeenCalledWith(req.user, query);
    expect(catalog.findOne).toHaveBeenCalledWith(req.user, 'item');
  });
  it('passes the authenticated user, price text and optimistic version unchanged', () => {
    const dto = { name: 'Instalação', price: '25.50', durationMinutes: 45 };
    const edit = { version: 2, isActive: false };
    void controller.create(req, dto);
    void controller.update(req, 'item', edit);
    expect(catalog.create).toHaveBeenCalledWith(req.user, dto);
    expect(catalog.update).toHaveBeenCalledWith(req.user, 'item', edit);
  });
});

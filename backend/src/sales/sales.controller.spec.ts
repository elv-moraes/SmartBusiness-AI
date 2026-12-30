import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { ListSalesDto } from './dto/sale.dto';
import { SalesController } from './sales.controller';
import type { SalesService } from './sales.service';

describe('SalesController', () => {
  const service = {
    create: jest.fn(),
    cancel: jest.fn(),
    findOne: jest.fn(),
    findAll: jest.fn(),
  };
  const controller = new SalesController(service as unknown as SalesService);
  const req = {
    user: { companyId: 'company', sub: 'actor' },
  } as AuthenticatedRequest;
  const create = { items: [{ productId: 'product', quantity: 2 }] };
  const cancel = { reason: 'Duplicidade', returnedItems: [] };
  beforeEach(() => jest.clearAllMocks());

  it('passes the authenticated company and author on both commands', () => {
    void controller.create(req, 'order', create);
    void controller.cancel(req, 'sale', 'cancel', cancel);
    expect(service.create).toHaveBeenCalledWith(
      'company',
      'actor',
      'order',
      create,
    );
    expect(service.cancel).toHaveBeenCalledWith(
      'company',
      'actor',
      'sale',
      'cancel',
      cancel,
    );
  });
  it('checks both keys before reaching the service', () => {
    expect(() => controller.create(req, undefined, create)).toThrow(
      BadRequestException,
    );
    expect(() => controller.cancel(req, 'sale', '', cancel)).toThrow(
      BadRequestException,
    );
    expect(service.create).not.toHaveBeenCalled();
    expect(service.cancel).not.toHaveBeenCalled();
  });
  it('scopes list and detail to the authenticated company', () => {
    const filters = new ListSalesDto();
    void controller.findAll(req, filters);
    void controller.findOne(req, 'sale');
    expect(service.findAll).toHaveBeenCalledWith('company', 'actor', filters);
    expect(service.findOne).toHaveBeenCalledWith('company', 'actor', 'sale');
  });
});

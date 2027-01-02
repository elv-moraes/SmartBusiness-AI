import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { ListSalesDto } from './dto/sale.dto';
import { SalesController } from './sales.controller';
import type { SalesService } from './sales.service';

describe('SalesController', () => {
  const service = {
    create: jest.fn(),
    billAppointment: jest.fn(),
    cancel: jest.fn(),
    findOne: jest.fn(),
    findAll: jest.fn(),
  };
  const controller = new SalesController(service as unknown as SalesService);
  const req = {
    is: () => 'application/json',
    readableDidRead: true,
    user: { companyId: 'company', sub: 'actor', role: 'OWNER' },
  } as unknown as AuthenticatedRequest;
  const create = { items: [{ productId: 'product', quantity: 2 }] };
  const cancel = { reason: 'Duplicidade', returnedItems: [] };
  beforeEach(() => jest.clearAllMocks());

  it('requires a key and forwards the appointment and signed actor', () => {
    expect(() =>
      controller.billAppointment(req, 'booking', undefined, {}),
    ).toThrow(BadRequestException);
    expect(service.billAppointment).not.toHaveBeenCalled();
    void controller.billAppointment(req, 'booking', 'key', {
      discount: '0.10',
    });
    expect(service.billAppointment).toHaveBeenCalledWith(
      req.user,
      'booking',
      'key',
      { discount: '0.10' },
    );
  });
  it('never maps a missing body to a default bill', () => {
    const empty = { ...req, readableDidRead: false } as AuthenticatedRequest;
    expect(() =>
      controller.billAppointment(empty, 'booking', 'key', {}),
    ).toThrow(BadRequestException);
    expect(service.billAppointment).not.toHaveBeenCalled();
  });
  it('passes the authenticated company and author on both commands', () => {
    void controller.create(req, 'order', create);
    void controller.cancel(req, 'sale', 'cancel', cancel);
    expect(service.create).toHaveBeenCalledWith(req.user, 'order', create);
    expect(service.cancel).toHaveBeenCalledWith(
      req.user,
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
    expect(service.findAll).toHaveBeenCalledWith(req.user, filters);
    expect(service.findOne).toHaveBeenCalledWith(req.user, 'sale');
  });
});

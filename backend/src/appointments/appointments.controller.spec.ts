import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request.interface';
import { AppointmentsController } from './appointments.controller';
import type { AppointmentsService } from './appointments.service';
import { ListAppointmentsDto } from './dto/appointment.dto';

describe('AppointmentsController', () => {
  const req = {
    user: { companyId: 'tenant', sub: 'owner', role: 'OWNER' },
  } as AuthenticatedRequest;
  const agenda = {
    create: jest.fn(),
    reschedule: jest.fn(),
    close: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    professionals: jest.fn(),
  };
  const controller = new AppointmentsController(
    agenda as unknown as AppointmentsService,
  );
  const request = {
    customerId: 'client',
    serviceId: 'service',
    professionalId: 'person',
    startsAt: '2027-01-12T09:00:00-03:00',
  };
  const done = { version: 2, materials: [] };
  const cancel = { version: 1, reason: 'Ausência' };
  beforeEach(() => jest.clearAllMocks());

  it('passes the identity and requested filters into each private read', () => {
    const query = new ListAppointmentsDto();
    query.customerId = 'client';
    void controller.findAll(req, query);
    void controller.findOne(req, 'visit');
    void controller.professionals(req, { page: 1, limit: 50 });
    expect(agenda.findAll).toHaveBeenCalledWith(req.user, query);
    expect(agenda.findOne).toHaveBeenCalledWith(req.user, 'visit');
    expect(agenda.professionals).toHaveBeenCalledWith(req.user, {
      page: 1,
      limit: 50,
    });
  });
  it('keeps booking, version and closure parameters distinct', () => {
    const edit = { version: 1, startsAt: request.startsAt };
    void controller.create(req, 'book', request);
    void controller.reschedule(req, 'visit', edit);
    void controller.complete(req, 'visit', 'use', done);
    void controller.cancel(req, 'other', 'cancel', cancel);
    expect(agenda.create).toHaveBeenCalledWith(req.user, 'book', request);
    expect(agenda.reschedule).toHaveBeenCalledWith(req.user, 'visit', edit);
    expect(agenda.close).toHaveBeenNthCalledWith(
      1,
      req.user,
      'visit',
      'use',
      done,
    );
    expect(agenda.close).toHaveBeenNthCalledWith(
      2,
      req.user,
      'other',
      'cancel',
      cancel,
    );
  });
  it.each([undefined, '', 'with spaces', 'A'.repeat(129)])(
    'requires valid keys on all three commands %#',
    (key) => {
      expect(() => controller.create(req, key, request)).toThrow(
        BadRequestException,
      );
      expect(() => controller.complete(req, 'visit', key, done)).toThrow(
        BadRequestException,
      );
      expect(() => controller.cancel(req, 'visit', key, cancel)).toThrow(
        BadRequestException,
      );
      expect(agenda.create).not.toHaveBeenCalled();
      expect(agenda.close).not.toHaveBeenCalled();
    },
  );
});

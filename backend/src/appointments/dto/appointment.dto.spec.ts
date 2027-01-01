import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { randomUUID } from 'node:crypto';
import {
  BookAppointmentDto,
  CancelAppointmentDto,
  CompleteAppointmentDto,
  RescheduleDto,
  ListAppointmentsDto,
} from './appointment.dto';

const booking = {
  customerId: randomUUID(),
  professionalId: randomUUID(),
  serviceId: randomUUID(),
  startsAt: '2026-12-31T10:00:00-03:00',
};
const quantity = { productId: randomUUID(), quantity: 1 };
const options = { whitelist: true, forbidNonWhitelisted: true };

describe('Appointment contract', () => {
  it.each([
    '2026-10-11T11:30Z',
    '2028-02-29T23:59:59.999+14:00',
    '2026-10-11T09:20:30-03:00',
  ])('accepts an explicit instant %s', (startsAt) => {
    expect(
      validateSync(
        plainToInstance(BookAppointmentDto, { ...booking, startsAt }),
        options,
      ),
    ).toEqual([]);
    expect(
      validateSync(
        plainToInstance(RescheduleDto, { version: 1, startsAt }),
        options,
      ),
    ).toEqual([]);
  });
  it.each([
    '2025-02-29T14:00:00Z',
    '2025-01-01',
    '2025-01-01T01:00',
    '2025-01-01T13:00:00.1234Z',
    '2025-12-31T24:00:00Z',
    '2025-12-31T14:00:00+14:01',
    '2025-12-31T14:00:00-03:61',
    null,
    0,
  ])('rejects ambiguous or invalid dates %j', (startsAt) => {
    expect(
      validateSync(
        plainToInstance(BookAppointmentDto, { ...booking, startsAt }),
        options,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      validateSync(
        plainToInstance(ListAppointmentsDto, { startDate: startsAt }),
        options,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      validateSync(
        plainToInstance(RescheduleDto, { version: 1, startsAt }),
        options,
      ).length,
    ).toBeGreaterThan(0);
  });
  it.each([
    { version: 0 },
    { version: '1' },
    { version: null },
    { version: 2147483647 },
    { version: 1, customerId: booking.customerId },
  ])('rejects stale request shapes %j', (change) => {
    expect(
      validateSync(
        plainToInstance(RescheduleDto, {
          startsAt: booking.startsAt,
          ...change,
        }),
        options,
      ).length,
    ).toBeGreaterThan(0);
  });
  it.each([
    undefined,
    null,
    {},
    [null],
    [[quantity]],
    [{ productId: quantity.productId, quantity: 0 }],
    [{ ...quantity, quantity: 1.1 }],
    [{ ...quantity, quantity: 2147483648 }],
    [{ ...quantity, appointmentId: randomUUID() }],
    Array.from({ length: 101 }, () => quantity),
  ])('rejects invalid material input %#', (materials) => {
    expect(
      validateSync(
        plainToInstance(CompleteAppointmentDto, { version: 1, materials }),
        options,
      ).length,
    ).toBeGreaterThan(0);
  });
  it('supports explicit empty materials or up to 100 different products', () => {
    for (const materials of [
      [],
      Array.from({ length: 100 }, () => ({
        productId: randomUUID(),
        quantity: 1,
      })),
    ]) {
      expect(
        validateSync(
          plainToInstance(CompleteAppointmentDto, { version: 1, materials }),
          options,
        ),
      ).toEqual([]);
    }
  });
  it.each([' ', 'A', '\0z', 'ab\ud800', 'A'.repeat(501)])(
    'rejects malformed cancellation reasons %#',
    (reason) => {
      expect(
        validateSync(
          plainToInstance(CancelAppointmentDto, { version: 1, reason }),
          options,
        ),
      ).toHaveLength(1);
    },
  );
  it('trims a reason and never accepts a material on a cancellation', () => {
    const dto = plainToInstance(CancelAppointmentDto, {
      reason: '  Pedidos do cliente  ',
      materials: [],
      version: 1,
    });
    expect(dto.reason).toBe('Pedidos do cliente');
    expect(validateSync(dto, options)).toHaveLength(1);
  });
  it('rejects unknown status, invalid filters and excess page size', () => {
    const dto = plainToInstance(ListAppointmentsDto, {
      customerId: 'invalid',
      professionalId: 'invalid',
      serviceId: 'invalid',
      limit: '101',
      status: 'PAID',
    });
    expect(validateSync(dto, options)).toHaveLength(5);
  });
});

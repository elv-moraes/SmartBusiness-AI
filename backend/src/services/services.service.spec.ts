import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import {
  CreateServiceDto,
  UpdateServiceDto,
  ListServicesDto,
} from './dto/service.dto';
import { ServicesService } from './services.service';

const valid = { name: 'Corte', price: '45.9', durationMinutes: 30 };
describe('Service catalog contract', () => {
  it.each([
    { name: ' ' },
    { name: ' A ' },
    { name: 'a\u0000b' },
    { name: 'A'.repeat(121) },
    { name: 'ab\udc00' },
    { price: '-1' },
    { price: 1 },
    { price: '1.234' },
    { price: '1e3' },
    { price: '10000000000' },
    { durationMinutes: 0 },
    { durationMinutes: '60' },
    { durationMinutes: 1.5 },
    { durationMinutes: 1441 },
  ])('rejects invalid create and edit %j', (fields) => {
    expect(
      validateSync(plainToInstance(CreateServiceDto, { ...valid, ...fields }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      validateSync(plainToInstance(UpdateServiceDto, { version: 1, ...fields }))
        .length,
    ).toBeGreaterThan(0);
  });
  it.each([
    { version: 0 },
    { version: 1, isActive: null },
    { version: 1, isActive: 'false' },
    { version: 2147483647 },
    { version: 1, price: null },
  ])('rejects invalid patch %j', (data) => {
    expect(
      validateSync(plainToInstance(UpdateServiceDto, data)).length,
    ).toBeGreaterThan(0);
  });
  it('accepts free work and the upper boundaries', () => {
    for (const price of ['0', '9999999999.99']) {
      const dto = plainToInstance(CreateServiceDto, {
        price,
        durationMinutes: 1440,
        name: '  ' + '✈️'.repeat(60) + '  ',
      });
      expect(validateSync(dto)).toEqual([]);
      expect(dto.name).toBe('✈️'.repeat(60));
    }
  });
  it('parses exact booleans only', () => {
    expect(
      plainToInstance(ListServicesDto, { isActive: 'false' }).isActive,
    ).toBe(false);
    expect(
      plainToInstance(ListServicesDto, { isActive: 'true' }).isActive,
    ).toBe(true);
    expect(
      validateSync(plainToInstance(ListServicesDto, { isActive: '0' })),
    ).toHaveLength(1);
  });
});

describe('ServicesService', () => {
  const actor = { companyId: 'a', sub: 'me', role: 'MANAGER' } as const;
  const catalog = {
    create: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    updateManyAndReturn: jest.fn(),
  };
  const tx = { $queryRaw: jest.fn(), service: catalog };
  const row = { ...valid, id: 'id', price: new Prisma.Decimal('45.9') };
  const subject = new ServicesService({
    withCompanyContext: (_company: string, run: (t: typeof tx) => unknown) =>
      run(tx),
  } as unknown as PrismaService);
  beforeEach(() => {
    jest.resetAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: actor.role }]);
  });
  it('uses the authenticated company and decimal strings', async () => {
    catalog.create.mockResolvedValue(row);
    const dto = { ...valid, companyId: 'b', version: 7 };
    await expect(subject.create(actor, dto)).resolves.toEqual({
      ...row,
      price: '45.90',
    });
    expect(catalog.create).toHaveBeenCalledWith({
      data: { ...valid, companyId: 'a' },
      select: {
        id: true,
        name: true,
        price: true,
        durationMinutes: true,
        isActive: true,
        version: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });
  it('keeps lookups literal and paginated within one company', async () => {
    catalog.findMany.mockResolvedValue([row]);
    catalog.count.mockResolvedValue(4);
    const list = await subject.findAll(actor, {
      page: 2,
      limit: 3,
      isActive: false,
      search: '50%_',
    });
    const where = {
      companyId: 'a',
      isActive: false,
      name: { contains: '50\\%\\_', mode: 'insensitive' },
    };
    expect(catalog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 3, take: 3 }),
    );
    expect(catalog.count).toHaveBeenCalledWith({ where });
    expect(list.meta).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
    expect(list.data[0].price).toBe('45.90');
  });
  it('checks current permissions on reads and writes', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: actor.sub, role: 'EMPLOYEE' }]);
    await expect(subject.findOne(actor, 'id')).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(subject.create(actor, valid)).rejects.toThrow(
      ForbiddenException,
    );
    expect(catalog.create).not.toHaveBeenCalled();
  });
  it('keeps conflicts distinct from missing or cross-tenant records', async () => {
    catalog.updateManyAndReturn.mockResolvedValue([]);
    catalog.findFirst.mockResolvedValueOnce(row).mockResolvedValue(null);
    const run = () =>
      subject.update(actor, 'id', { version: 1, isActive: false });
    await expect(run()).rejects.toThrow(ConflictException);
    await expect(run()).rejects.toThrow(NotFoundException);
    await expect(subject.findOne(actor, 'id')).rejects.toThrow(
      NotFoundException,
    );
    expect(catalog.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'id', companyId: 'a', version: 1 },
        data: {
          version: { increment: 1 },
          isActive: false,
        },
      }),
    );
  });
  it('returns updated values and rejects empty changes', async () => {
    catalog.updateManyAndReturn.mockResolvedValue([row]);
    catalog.findFirst.mockResolvedValue(row);
    await expect(
      subject.update(actor, 'id', { version: 1, name: valid.name }),
    ).resolves.toEqual(await subject.findOne(actor, 'id'));
    expect(() => subject.update(actor, 'id', { version: 1 })).toThrow(
      BadRequestException,
    );
  });
  it('maps name conflicts and propagates other failures', async () => {
    const failure = new Error('storage');
    catalog.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockRejectedValue(failure);
    await expect(subject.create(actor, valid)).rejects.toThrow(
      ConflictException,
    );
    await expect(subject.create(actor, valid)).rejects.toBe(failure);
  });
});

import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { CompaniesService } from './companies.service';

describe('CompaniesService', () => {
  let service: CompaniesService;
  const companyId = '550e8400-e29b-41d4-a716-446655440000';
  const actor = { companyId, sub: 'actor', role: 'OWNER' } as const;
  const company = { id: companyId, name: 'Empresa Teste' };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'actor', role: 'OWNER' }]),
    company: { findUnique: jest.fn(), update: jest.fn() },
  };
  const withCompanyContext = jest.fn(
    (_companyId: string, callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
  );

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        CompaniesService,
        { provide: PrismaService, useValue: { withCompanyContext } },
      ],
    }).compile();
    service = module.get(CompaniesService);
  });

  afterEach(() => {
    expect(withCompanyContext).toHaveBeenCalledTimes(1);
    expect(withCompanyContext).toHaveBeenCalledWith(
      companyId,
      expect.any(Function),
      {
        isolationLevel: expect.stringMatching(
          /^(ReadCommitted|RepeatableRead)$/,
        ) as unknown,
      },
    );
  });

  it('looks up only the authenticated company using tx', async () => {
    tx.company.findUnique.mockResolvedValue(company);
    await expect(service.findOne(actor)).resolves.toEqual(company);
    expect(tx.company.findUnique).toHaveBeenCalledWith({
      where: { id: companyId },
    });
  });

  it('returns 404 when the company is not visible', async () => {
    tx.company.findUnique.mockResolvedValue(null);
    await expect(service.findOne(actor)).rejects.toThrow(NotFoundException);
  });

  it('updates the authenticated company in one statement, ignoring an injected id', async () => {
    const dto = { name: company.name, id: 'other-company' };
    tx.company.update.mockResolvedValue(company);
    await expect(service.update(actor, dto)).resolves.toEqual(company);
    expect(tx.company.findUnique).not.toHaveBeenCalled();
    expect(tx.company.update).toHaveBeenCalledWith({
      where: { id: companyId },
      data: { name: company.name },
    });
  });

  it('returns 404 for a missing company on update', async () => {
    tx.company.update.mockRejectedValue({ code: 'P2025' });
    await expect(service.update(actor, { name: 'Test' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns a conflict for an already registered document', async () => {
    tx.company.update.mockRejectedValueOnce({ code: 'P2002' });
    await expect(
      service.update(actor, { document: '123456789' }),
    ).rejects.toThrow(ConflictException);
  });

  it('propagates unexpected errors', async () => {
    const failure = new Error('database failure');
    tx.company.update.mockRejectedValue(failure);
    await expect(service.update(actor, { name: 'Test' })).rejects.toBe(failure);
  });
});

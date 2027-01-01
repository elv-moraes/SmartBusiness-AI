import { ConfigService } from '@nestjs/config';
import { PrismaService, type PrismaTransactionClient } from './prisma.service';

describe('PrismaService', () => {
  const companyId = '550e8400-e29b-41d4-a716-446655440000';
  const queryRaw = jest.fn();
  const txMock: Pick<PrismaTransactionClient, '$queryRaw'> = {
    $queryRaw: queryRaw,
  };
  let service: PrismaService;
  let transaction: jest.SpyInstance;

  beforeEach(() => {
    service = new PrismaService(
      new ConfigService({ DATABASE_URL: 'postgresql://localhost/test' }),
    );
    queryRaw.mockReset().mockResolvedValue([{ set_config: companyId }]);
    transaction = jest
      .spyOn(service, '$transaction')
      .mockImplementation((handler) =>
        handler(txMock as PrismaTransactionClient),
      );
  });

  it('opens an interactive transaction and returns the callback result', async () => {
    const result = { ok: true };
    const callback = jest.fn().mockResolvedValue(result);
    await expect(
      service.withCompanyContext(companyId, callback),
    ).resolves.toEqual(result);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(txMock);
  });

  it('configures app.company_id before running the callback', async () => {
    const callback = jest.fn().mockResolvedValue('done');
    await expect(service.withCompanyContext(companyId, callback)).resolves.toBe(
      'done',
    );
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      callback.mock.invocationCallOrder[0],
    );
  });

  it('sets the parameterized tenant and UTC clock for this transaction only', async () => {
    await service.withCompanyContext(companyId, () =>
      Promise.resolve(undefined),
    );
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [strings, parameterizedCompanyId] = queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      string,
    ];
    expect(Array.from(strings).join('?').replace(/\s+/g, ' ').trim()).toBe(
      "SELECT set_config('app.company_id', ?, true) AS tenant, set_config('TimeZone', 'UTC', true) AS timezone",
    );
    expect(parameterizedCompanyId).toBe(companyId);
  });

  it('passes the same TransactionClient to set_config and the callback', async () => {
    await service.withCompanyContext(companyId, (tx) => {
      expect(tx).toBe(txMock);
      expect(queryRaw.mock.contexts[0]).toBe(tx);
      return Promise.resolve();
    });
  });

  it('never runs business queries if context setup fails', async () => {
    const error = new Error('set_config failed');
    const callback = jest.fn();
    queryRaw.mockRejectedValueOnce(error);
    await expect(service.withCompanyContext(companyId, callback)).rejects.toBe(
      error,
    );
    expect(callback).not.toHaveBeenCalled();
  });

  it('propagates callback errors through the transaction', async () => {
    const error = new Error('callback failed');
    await expect(
      service.withCompanyContext(companyId, () => Promise.reject(error)),
    ).rejects.toBe(error);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });
});

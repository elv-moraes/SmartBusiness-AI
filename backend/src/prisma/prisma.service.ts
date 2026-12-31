import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client';

export type PrismaTransactionClient = Prisma.TransactionClient;

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(configService: ConfigService) {
    const connectionString = configService.getOrThrow<string>('DATABASE_URL');

    const adapter = new PrismaPg({
      connectionString,
    });

    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  withCompanyContext<T>(
    companyId: string,
    callback: (tx: PrismaTransactionClient) => Promise<T>,
    options?: { isolationLevel: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      // The pg adapter binds UTC calendar fields without an offset. Keep the
      // database clock and timestamptz I/O in UTC for this transaction only.
      await tx.$queryRaw`
        SELECT set_config('app.company_id', ${companyId}, true) AS tenant,
               set_config('TimeZone', 'UTC', true) AS timezone
      `;

      return callback(tx);
    }, options);
  }
}

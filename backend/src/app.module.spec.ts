import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

describe('AppModule', () => {
  it('should compile with global security modules configured', async () => {
    // Compilation constructs Prisma and JWT providers without opening a database.
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          DATABASE_URL: 'postgresql://127.0.0.1/test',
          JWT_SECRET: randomUUID(),
        }),
      )
      .compile();

    try {
      expect(module.get(PrismaService)).toHaveProperty(
        'withCompanyContext',
        expect.any(Function),
      );
      expect(module.get(JwtService)).toBeInstanceOf(JwtService);
    } finally {
      await module.close();
    }
  });
});

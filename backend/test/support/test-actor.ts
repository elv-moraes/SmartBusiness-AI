import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import type { JwtPayload } from '../../src/auth/jwt-payload.interface';
import type { UserRole } from '../../src/generated/prisma/enums';
import type { PrismaService } from '../../src/prisma/prisma.service';

let fixtureHash: Promise<string> | undefined;

export async function createTestActor(
  prisma: PrismaService,
  companyId: string,
  role: UserRole,
): Promise<JwtPayload> {
  // These fixtures only sign tokens. Login tests use their own passwords.
  fixtureHash ??= argon2.hash(randomUUID(), { type: argon2.argon2id });
  const passwordHash = await fixtureHash;
  const sub = randomUUID();
  await prisma.withCompanyContext(companyId, (tx) =>
    tx.user.create({
      data: {
        id: sub,
        companyId,
        role,
        name: 'Operador',
        email: sub + '@example.test',
        passwordHash,
      },
      select: { id: true },
    }),
  );
  return { sub, companyId, role };
}

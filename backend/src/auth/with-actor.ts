import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Prisma, type UserRole } from '../generated/prisma/client';
import type {
  PrismaService,
  PrismaTransactionClient,
} from '../prisma/prisma.service';
import type { JwtPayload } from './jwt-payload.interface';

type Access = {
  roles: readonly UserRole[];
} & ({ mode: 'read' } | { mode: 'write'; targetUserId?: string });

// Check the signed identity and current membership in the same transaction
// as the operation. An old token can neither keep nor acquire extra rights.
export function withActor<T>(
  prisma: PrismaService,
  actor: JwtPayload,
  access: Access,
  run: (tx: PrismaTransactionClient, companyId: string) => Promise<T>,
): Promise<T> {
  const { companyId, sub, role } = actor;
  const writing = access.mode === 'write';
  const target = writing ? access.targetUserId : undefined;
  return prisma.withCompanyContext(
    companyId,
    async (tx) => {
      // If two owners edit each other, locking just the actor first can
      // deadlock. Take both update locks in a deterministic order instead.
      const users = target
        ? Prisma.sql`id IN (${sub}::uuid, ${target}::uuid)`
        : Prisma.sql`id = ${sub}::uuid`;
      const lock = target
        ? Prisma.sql`FOR UPDATE`
        : writing
          ? Prisma.sql`FOR SHARE`
          : Prisma.empty;
      const rows = await tx.$queryRaw<{ id: string; role: UserRole }[]>`
        SELECT id, role::text AS role FROM public.users
        WHERE company_id = ${companyId}::uuid AND is_active AND ${users}
        ORDER BY id ${lock}
      `;
      const member = rows.find((row) => row.id === sub.toLowerCase());
      if (!member) throw new UnauthorizedException('Sessão inválida.');
      if (!access.roles.includes(role) || !access.roles.includes(member.role)) {
        throw new ForbiddenException('Operação não permitida.');
      }
      return run(tx, companyId);
    },
    {
      // Writers must observe commits made while waiting on a lock.
      // Readers keep one snapshot for authorization, page and count.
      isolationLevel: writing
        ? Prisma.TransactionIsolationLevel.ReadCommitted
        : Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );
}

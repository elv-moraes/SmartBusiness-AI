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

type CanAccess = (permission: Pick<Access, 'roles'>) => boolean;

async function requireActor(
  tx: PrismaTransactionClient,
  actor: JwtPayload,
  access: Access,
) {
  const { companyId, sub, role } = actor;
  const writing = access.mode === 'write';
  const target = writing ? access.targetUserId : undefined;
  // A disabled target can be reactivated, so it must participate in the
  // same UUID lock order. Only an active row can authorize the caller.
  const users = target
    ? Prisma.sql`id IN (${sub}::uuid, ${target}::uuid) AND (is_active OR id <> ${sub}::uuid)`
    : Prisma.sql`id = ${sub}::uuid AND is_active`;
  const lock = target
    ? Prisma.sql`FOR UPDATE`
    : writing
      ? Prisma.sql`FOR SHARE`
      : Prisma.empty;
  const rows = await tx.$queryRaw<{ id: string; role: UserRole }[]>`
    SELECT id, role::text AS role FROM public.users
    WHERE company_id = ${companyId}::uuid AND ${users}
    ORDER BY id ${lock}
  `;
  const member = rows.find((row) => row.id === sub.toLowerCase());
  if (!member) throw new UnauthorizedException('Sessão inválida.');
  // Field-level access uses the same signed and live roles as the operation.
  const can: CanAccess = ({ roles }) =>
    roles.includes(role) && roles.includes(member.role);
  if (!can(access)) {
    throw new ForbiddenException('Operação não permitida.');
  }
  return can;
}

// Check the signed identity and current membership in the same transaction
// as the operation. An old token can neither keep nor acquire extra rights.
export function withActor<T>(
  prisma: PrismaService,
  actor: JwtPayload,
  access: Access,
  run: (
    tx: PrismaTransactionClient,
    companyId: string,
    can: CanAccess,
  ) => Promise<T>,
): Promise<T> {
  const { companyId } = actor;
  const writing = access.mode === 'write';
  return prisma.withCompanyContext(
    companyId,
    async (tx) => {
      if (writing && access.targetUserId) {
        // Reject a revoked caller before locking anyone else's account.
        // Taking a lock on the caller first could deadlock reciprocal edits.
        await requireActor(tx, actor, { mode: 'read', roles: access.roles });
      }
      // Always recheck under the write locks, including after a lock wait.
      const can = await requireActor(tx, actor, access);
      return run(tx, companyId, can);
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

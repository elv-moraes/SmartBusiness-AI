import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '../generated/prisma/enums';
import type { PrismaService } from '../prisma/prisma.service';
import {
  manageAccess,
  managementRead,
  ownerWrite,
  readAccess,
} from './permissions';
import { withActor } from './with-actor';

describe('withActor', () => {
  const actor = {
    companyId: '218ca673-4d85-4839-87d4-a23e362c1128',
    sub: 'ff16c67b-9965-48a0-bb17-599aa9ecc520',
    role: UserRole.OWNER,
  };
  const target = {
    id: '04259155-25f2-486b-87eb-de129d6b0c5e',
    role: UserRole.OWNER,
  };
  const edit = { ...ownerWrite, targetUserId: target.id };

  function setup() {
    const tx = { $queryRaw: jest.fn() };
    const withCompanyContext = jest.fn(
      (_company: string, body: (client: typeof tx) => Promise<unknown>) =>
        body(tx),
    );
    const prisma = { withCompanyContext } as unknown as PrismaService;
    const run = jest.fn().mockResolvedValue('ok');
    return { tx, withCompanyContext, prisma, run };
  }

  it.each([
    [readAccess, 'RepeatableRead'],
    [manageAccess, 'ReadCommitted'],
  ] as const)(
    'uses the same tenant transaction in %s mode',
    async (access, isolationLevel) => {
      const { tx, withCompanyContext, prisma, run } = setup();
      tx.$queryRaw.mockResolvedValue([
        { id: actor.sub, role: UserRole.MANAGER },
      ]);
      const signed = { ...actor, sub: actor.sub.toUpperCase() };
      await expect(withActor(prisma, signed, access, run)).resolves.toBe('ok');
      expect(withCompanyContext).toHaveBeenCalledWith(
        actor.companyId,
        expect.any(Function),
        { isolationLevel },
      );
      expect(run).toHaveBeenCalledWith(
        tx,
        actor.companyId,
        expect.any(Function),
      );
    },
  );

  it.each([
    [UserRole.MANAGER, UserRole.OWNER, true],
    [UserRole.OWNER, UserRole.EMPLOYEE, false],
    [UserRole.EMPLOYEE, UserRole.MANAGER, false],
  ] as const)(
    'limits optional fields to permissions shared by %s and %s',
    async (signed, live, expected) => {
      const { tx, prisma } = setup();
      tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: live }]);
      const result = await withActor(
        prisma,
        { ...actor, role: signed },
        readAccess,
        (_tx, _company, can) => Promise.resolve(can(managementRead)),
      );
      expect(result).toBe(expected);
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    },
  );

  it('does not treat the target as the actor when the actor is missing', async () => {
    const { tx, prisma, run } = setup();
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: actor.sub, role: actor.role }])
      .mockResolvedValueOnce([target]);
    await expect(withActor(prisma, actor, edit, run)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it('rejects a demoted actor even when the first row is a privileged target', async () => {
    const { tx, prisma, run } = setup();
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: actor.sub, role: actor.role }])
      .mockResolvedValueOnce([
        target,
        { id: actor.sub, role: UserRole.MANAGER },
      ]);
    await expect(withActor(prisma, actor, edit, run)).rejects.toThrow(
      ForbiddenException,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it('checks the signed role even when called without a controller', async () => {
    const { tx, prisma, run } = setup();
    const signed = { ...actor, role: UserRole.EMPLOYEE };
    tx.$queryRaw.mockResolvedValue([{ id: actor.sub, role: UserRole.OWNER }]);
    await expect(withActor(prisma, signed, manageAccess, run)).rejects.toThrow(
      ForbiddenException,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it('stops before the operation if the membership lookup fails', async () => {
    const { tx, prisma, run } = setup();
    const error = new Error('Lookup failed');
    tx.$queryRaw.mockRejectedValue(error);
    await expect(withActor(prisma, actor, readAccess, run)).rejects.toBe(error);
    expect(run).not.toHaveBeenCalled();
  });
});

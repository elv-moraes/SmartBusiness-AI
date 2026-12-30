import { inspect } from 'node:util';
import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

describe('UsersService', () => {
  let service: UsersService;

  const argon2Mock = argon2 as unknown as {
    argon2id: number;
    hash: jest.Mock;
  };

  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'actor', role: 'OWNER' }]),
    company: {
      findUnique: jest.fn(),
    },
    user: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };

  const prismaServiceMock = {
    withCompanyContext: jest.fn(
      (_companyId: string, callback: (client: typeof tx) => Promise<unknown>) =>
        callback(tx),
    ),
  };

  const companyId = '550e8400-e29b-41d4-a716-446655440000';
  const actor = { companyId, sub: 'actor', role: 'OWNER' } as const;
  const userId = '123e4567-e89b-42d3-a456-426614174000';

  const publicUser = {
    id: userId,
    companyId,
    name: 'Usuário Teste',
    email: 'usuario@empresa.com',
    role: UserRole.OWNER,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: prismaServiceMock,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    const context = prismaServiceMock.withCompanyContext;
    if (argon2Mock.hash.mock.calls.length > 0) {
      expect(context).toHaveBeenCalledTimes(2);
      expect(context).toHaveBeenNthCalledWith(
        1,
        companyId,
        expect.any(Function),
        { isolationLevel: 'RepeatableRead' },
      );
      expect(context).toHaveBeenNthCalledWith(
        2,
        companyId,
        expect.any(Function),
        { isolationLevel: 'ReadCommitted' },
      );
    } else {
      expect(context).toHaveBeenCalledTimes(1);
      expect(context).toHaveBeenCalledWith(
        companyId,
        expect.any(Function),
        expect.any(Object),
      );
    }
  });

  it('rejects a deactivated owner before hashing a new user password', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(
      service.create(actor, {
        name: 'Test',
        email: publicUser.email,
        password: 'test-only',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(argon2Mock.hash).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('rejects a demoted owner before hashing a password change', async () => {
    tx.$queryRaw.mockResolvedValueOnce([
      { id: actor.sub, role: UserRole.MANAGER },
    ]);
    await expect(
      service.update(userId, actor, { password: 'test-only' }),
    ).rejects.toThrow(ForbiddenException);
    expect(argon2Mock.hash).not.toHaveBeenCalled();
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it.each(['create', 'update'])(
    'rechecks privileges lost during hashing on %s',
    async (method) => {
      argon2Mock.hash.mockImplementationOnce(() => {
        tx.$queryRaw.mockResolvedValueOnce([
          { id: actor.sub, role: UserRole.EMPLOYEE },
        ]);
        return Promise.resolve('unused-hash');
      });

      const password = 'test-only';
      const result =
        method === 'create'
          ? service.create(actor, {
              name: 'Test',
              email: publicUser.email,
              password,
            })
          : service.update(userId, actor, { password });
      await expect(result).rejects.toThrow(ForbiddenException);
      expect(argon2Mock.hash).toHaveBeenCalledTimes(1);
      expect(tx.user.create).not.toHaveBeenCalled();
      expect(tx.user.update).not.toHaveBeenCalled();
    },
  );

  it('cannot list users if the company is missing', async () => {
    tx.company.findUnique.mockResolvedValue(null);
    await expect(service.findAll(actor)).rejects.toThrow(NotFoundException);
    expect(tx.user.findMany).not.toHaveBeenCalled();
  });

  it('should create a user with a password hash', async () => {
    const dto = {
      companyId: 'untrusted-company',
      name: 'Usuário Teste',
      email: 'usuario@empresa.com',
      password: 'SenhaTeste123!',
      role: UserRole.OWNER,
    };

    tx.company.findUnique.mockResolvedValue({
      id: companyId,
    });

    argon2Mock.hash.mockResolvedValue('hashed-password');
    tx.user.create.mockResolvedValue(publicUser);

    await expect(service.create(actor, dto)).resolves.toEqual(publicUser);

    expect(argon2Mock.hash).toHaveBeenCalledWith(dto.password, {
      type: argon2Mock.argon2id,
    });

    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        companyId,
        name: dto.name,
        email: dto.email,
        role: dto.role,
        passwordHash: 'hashed-password',
      },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('should reject user creation when company does not exist', async () => {
    tx.company.findUnique.mockResolvedValue(null);

    await expect(
      service.create(actor, {
        name: 'Usuário Teste',
        email: 'usuario@empresa.com',
        password: 'SenhaTeste123!',
      }),
    ).rejects.toThrow(NotFoundException);

    expect(tx.company.findUnique).toHaveBeenCalledWith({
      where: { id: companyId },
      select: { id: true },
    });
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('should throw ConflictException for duplicated email', async () => {
    tx.company.findUnique.mockResolvedValue({
      id: companyId,
    });

    argon2Mock.hash.mockResolvedValue('hashed-password');

    tx.user.create.mockRejectedValue({
      code: 'P2002',
    });

    await expect(
      service.create(actor, {
        name: 'Usuário Teste',
        email: 'usuario@empresa.com',
        password: 'SenhaTeste123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('should list only users from the informed company', async () => {
    tx.company.findUnique.mockResolvedValue({
      id: companyId,
    });

    tx.user.findMany.mockResolvedValue([publicUser]);

    await expect(service.findAll(actor)).resolves.toEqual([publicUser]);

    expect(tx.user.findMany).toHaveBeenCalledWith({
      where: {
        companyId,
      },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  });

  it('should throw NotFoundException when user does not exist', async () => {
    tx.user.findFirst.mockResolvedValue(null);

    await expect(service.findOne(userId, actor)).rejects.toThrow(
      NotFoundException,
    );

    expect(tx.user.findFirst).toHaveBeenCalledWith({
      where: {
        id: userId,
        companyId,
      },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('should hash a new password when updating a user', async () => {
    argon2Mock.hash.mockResolvedValue('new-password-hash');

    const updatedUser = {
      ...publicUser,
      name: 'Usuário Atualizado',
    };

    tx.user.update.mockResolvedValue(updatedUser);

    await expect(
      service.update(userId, actor, {
        name: 'Usuário Atualizado',
        password: 'NovaSenha123!',
      }),
    ).resolves.toEqual(updatedUser);

    expect(tx.user.findFirst).not.toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        companyId,
      },
      data: {
        name: 'Usuário Atualizado',
        passwordHash: 'new-password-hash',
      },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it('should deactivate the user instead of deleting it', async () => {
    const inactiveUser = {
      ...publicUser,
      isActive: false,
    };

    tx.user.update.mockResolvedValue(inactiveUser);

    await expect(service.remove(userId, actor)).resolves.toEqual(inactiveUser);

    expect(tx.user.findFirst).not.toHaveBeenCalled();
    expect(tx.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        companyId,
      },
      data: {
        isActive: false,
      },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  });

  it.each(['update', 'remove'])(
    'returns 404 for missing or foreign rows on %s',
    async (method) => {
      tx.user.update.mockRejectedValue({ code: 'P2025' });
      const result =
        method === 'update'
          ? service.update(userId, actor, { name: 'Update' })
          : service.remove(userId, actor);
      await expect(result).rejects.toThrow(NotFoundException);
      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: userId, companyId } }),
      );
    },
  );

  it('returns 409 for duplicate e-mails on update', async () => {
    tx.user.update.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.update(userId, actor, { email: publicUser.email }),
    ).rejects.toThrow(ConflictException);
  });

  it.each(['create', 'update'] as const)(
    'keeps sensitive Prisma error details out of logs and exceptions on %s',
    async (method) => {
      const marker = 'sensitive-hash-marker';
      const password = 'test-only-input';
      const error = Object.assign(
        new Error('Invalid invocation with passwordHash=' + marker),
        {
          code: method === 'create' ? 'P2024' : marker,
        },
      );
      const log = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      try {
        argon2Mock.hash.mockResolvedValueOnce(marker);
        tx.user[method].mockRejectedValueOnce(error);
        if (method === 'create') {
          tx.company.findUnique.mockResolvedValueOnce({ id: companyId });
        }
        const result =
          method === 'create'
            ? service.create(actor, {
                name: 'Test',
                email: publicUser.email,
                password,
              })
            : service.update(userId, actor, { password });
        const failure: unknown = await result.catch((cause: unknown) => cause);
        expect(failure).toBeInstanceOf(InternalServerErrorException);
        expect(log).toHaveBeenCalledTimes(1);
        const output = inspect([failure, log.mock.calls], { depth: null });
        if (method === 'create') expect(output).toContain('P2024');
        expect(output.includes(marker)).toBe(false);
        expect(output.includes(password)).toBe(false);
      } finally {
        log.mockRestore();
      }
    },
  );

  it('does not forward companyId or passwordHash from an update payload', async () => {
    const payload = {
      name: 'Test',
      companyId: 'other',
      passwordHash: 'ignored',
    };
    tx.user.update.mockResolvedValue(publicUser);
    await service.update(userId, actor, payload);
    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Test' } }),
    );
  });
});

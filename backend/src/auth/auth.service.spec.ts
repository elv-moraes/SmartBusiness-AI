import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;

  const argon2Mock = argon2 as unknown as {
    hash: jest.Mock;
    verify: jest.Mock;
  };

  const prismaServiceMock = {
    $queryRaw: jest.fn(),
  };

  const jwtServiceMock = {
    signAsync: jest.fn(),
  };

  const user = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    companyId: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Usuário Teste',
    email: 'usuario@empresa.com',
    passwordHash: 'hashed-password',
    role: UserRole.OWNER,
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: prismaServiceMock,
        },
        {
          provide: JwtService,
          useValue: jwtServiceMock,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should login an active user with valid credentials', async () => {
    prismaServiceMock.$queryRaw.mockResolvedValue([user]);
    argon2Mock.verify.mockResolvedValue(true);
    jwtServiceMock.signAsync.mockResolvedValue('jwt-token');

    await expect(
      service.login({
        email: '  USUARIO@EMPRESA.COM ',
        password: 'SenhaTeste123!',
      }),
    ).resolves.toEqual({
      accessToken: 'jwt-token',
      user: {
        id: user.id,
        companyId: user.companyId,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

    expect(prismaServiceMock.$queryRaw).toHaveBeenCalledTimes(1);
    const [sql, email] = prismaServiceMock.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      string,
    ];
    expect(sql.join('?')).toContain(
      'public.auth_lookup_user_by_email(?::text)',
    );
    expect(email).toBe(user.email);
    expect(argon2Mock.hash).not.toHaveBeenCalled();
    expect(argon2Mock.verify).toHaveBeenCalledWith(
      user.passwordHash,
      'SenhaTeste123!',
    );

    expect(jwtServiceMock.signAsync).toHaveBeenCalledWith({
      sub: user.id,
      companyId: user.companyId,
      role: user.role,
    });
  });

  it('rejects a missing or inactive user without signing a token', async () => {
    prismaServiceMock.$queryRaw.mockResolvedValue([]);

    await expect(
      service.login({ email: user.email, password: 'SenhaTeste123!' }),
    ).rejects.toThrow('E-mail ou senha inválidos.');

    expect(argon2Mock.hash).toHaveBeenCalledTimes(1);
    expect(argon2Mock.verify).not.toHaveBeenCalled();
    expect(jwtServiceMock.signAsync).not.toHaveBeenCalled();
  });

  it('propagates lookup failures without falling back to a user query', async () => {
    const error = new Error('Lookup unavailable');
    prismaServiceMock.$queryRaw.mockRejectedValue(error);
    await expect(
      service.login({ email: user.email, password: 'SenhaTeste123!' }),
    ).rejects.toBe(error);
    expect(jwtServiceMock.signAsync).not.toHaveBeenCalled();
  });

  it('should reject login when password is incorrect', async () => {
    prismaServiceMock.$queryRaw.mockResolvedValue([user]);
    argon2Mock.verify.mockResolvedValue(false);

    await expect(
      service.login({
        email: user.email,
        password: 'SenhaErrada123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(jwtServiceMock.signAsync).not.toHaveBeenCalled();
  });
});

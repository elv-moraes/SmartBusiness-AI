import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';

type LoginUser = Pick<
  User,
  'id' | 'companyId' | 'name' | 'email' | 'passwordHash' | 'role'
>;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(loginDto: LoginDto) {
    const email = loginDto.email.trim().toLowerCase();
    const [user] = await this.prisma.$queryRaw<LoginUser[]>`
      SELECT id, company_id AS "companyId", name, email,
             password_hash AS "passwordHash", role::text AS role
      FROM public.auth_lookup_user_by_email(${email}::text)
    `;

    if (!user) {
      // Keep Argon2 work on both failure paths without a stored dummy secret.
      await argon2.hash(loginDto.password, { type: argon2.argon2id });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const passwordMatches = await argon2.verify(
      user.passwordHash,
      loginDto.password,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const payload = {
      sub: user.id,
      companyId: user.companyId,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        companyId: user.companyId,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }
}

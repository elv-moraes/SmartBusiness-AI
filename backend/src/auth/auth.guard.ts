import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isEnum, isUUID } from 'class-validator';
import type { Request } from 'express';
import { UserRole } from '../generated/prisma/enums';
import type { AuthenticatedRequest } from './authenticated-request.interface';
import type { JwtPayload } from './jwt-payload.interface';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Token de acesso não informado.');
    }

    const payload = await this.jwtService
      .verifyAsync<JwtPayload>(token)
      .catch(() => null);

    // Verify the application claims before any tenant context is opened.
    if (
      !payload ||
      !isUUID(payload.sub) ||
      !isUUID(payload.companyId) ||
      !isEnum(payload.role, UserRole) ||
      !Number.isSafeInteger(payload.exp)
    ) {
      throw new UnauthorizedException('Token de acesso inválido ou expirado.');
    }

    request.user = payload;
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    return request.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];
  }
}

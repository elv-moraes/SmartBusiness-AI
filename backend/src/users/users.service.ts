import {
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ownerRead, ownerWrite } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly publicUserSelect = {
    id: true,
    companyId: true,
    name: true,
    email: true,
    role: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
  } as const;

  constructor(private readonly prisma: PrismaService) {}

  async create(actor: JwtPayload, dto: CreateUserDto) {
    const { name, email, role, password } = dto;
    try {
      const passwordHash = await this.hashForWrite(actor, password);
      return await withActor(
        this.prisma,
        actor,
        ownerWrite,
        async (tx, companyId) => {
          await this.ensureCompanyExists(tx, companyId);
          return tx.user.create({
            data: { companyId, name, email, role, passwordHash },
            select: this.publicUserSelect,
          });
        },
      );
    } catch (error: unknown) {
      this.handleWriteError(error, true);
    }
  }

  findAll(actor: JwtPayload) {
    return withActor(this.prisma, actor, ownerRead, async (tx, companyId) => {
      await this.ensureCompanyExists(tx, companyId);
      return tx.user.findMany({
        where: { companyId },
        select: this.publicUserSelect,
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  findOne(id: string, actor: JwtPayload) {
    return withActor(this.prisma, actor, ownerRead, async (tx, companyId) => {
      const user = await tx.user.findFirst({
        where: { id, companyId },
        select: this.publicUserSelect,
      });
      if (!user) throw new NotFoundException('Usuário não encontrado.');
      return user;
    });
  }

  async update(id: string, actor: JwtPayload, dto: UpdateUserDto) {
    const { name, email, role, isActive, password } = dto;
    try {
      const passwordHash = password
        ? await this.hashForWrite(actor, password)
        : undefined;
      return await withActor(
        this.prisma,
        actor,
        { ...ownerWrite, targetUserId: id },
        (tx, companyId) =>
          tx.user.update({
            where: { id, companyId },
            data: { name, email, role, isActive, passwordHash },
            select: this.publicUserSelect,
          }),
      );
    } catch (error: unknown) {
      this.handleWriteError(error, password !== undefined);
    }
  }

  remove(id: string, actor: JwtPayload) {
    return this.update(id, actor, { isActive: false });
  }

  private async hashForWrite(actor: JwtPayload, password: string) {
    // Reject stale credentials before Argon2. Release the read transaction
    // while hashing, then authorize the actual write again under lock.
    await withActor(this.prisma, actor, ownerRead, () => Promise.resolve());
    return argon2.hash(password, { type: argon2.argon2id });
  }

  private async ensureCompanyExists(
    tx: PrismaTransactionClient,
    companyId: string,
  ) {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Empresa não encontrada.');
  }

  private handleWriteError(error: unknown, writesPassword: boolean): never {
    if (
      error instanceof NotFoundException ||
      error instanceof UnauthorizedException ||
      error instanceof ForbiddenException
    )
      throw error;
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? error.code
        : undefined;
    if (code === 'P2002') {
      throw new ConflictException(
        'Já existe um usuário cadastrado com este e-mail.',
      );
    }
    if (code === 'P2003') {
      throw new NotFoundException('Empresa não encontrada.');
    }
    if (code === 'P2025') {
      throw new NotFoundException('Usuário não encontrado.');
    }
    if (!writesPassword) throw error;

    // Prisma errors can include the entire write payload, including passwordHash.
    const diagnostic =
      typeof code === 'string' && /^P\d{4}$/.test(code) ? ` (${code})` : '';
    this.logger.error(`Falha ao salvar credenciais de usuário${diagnostic}.`);
    throw new InternalServerErrorException();
  }
}

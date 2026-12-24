import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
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

  async create(dto: CreateUserDto & { companyId: string }) {
    const { companyId, name, email, role, password } = dto;
    // Keep password hashing outside the interactive transaction.
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    try {
      return await this.prisma.withCompanyContext(companyId, async (tx) => {
        await this.ensureCompanyExists(tx, companyId);
        return tx.user.create({
          data: { companyId, name, email, role, passwordHash },
          select: this.publicUserSelect,
        });
      });
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  findAll(companyId: string) {
    return this.prisma.withCompanyContext(companyId, async (tx) => {
      await this.ensureCompanyExists(tx, companyId);
      return tx.user.findMany({
        where: { companyId },
        select: this.publicUserSelect,
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  findOne(id: string, companyId: string) {
    return this.prisma.withCompanyContext(companyId, async (tx) => {
      const user = await tx.user.findFirst({
        where: { id, companyId },
        select: this.publicUserSelect,
      });
      if (!user) throw new NotFoundException('Usuário não encontrado.');
      return user;
    });
  }

  async update(id: string, companyId: string, dto: UpdateUserDto) {
    const { name, email, role, isActive, password } = dto;
    const passwordHash = password
      ? await argon2.hash(password, { type: argon2.argon2id })
      : undefined;

    try {
      return await this.prisma.withCompanyContext(companyId, (tx) =>
        tx.user.update({
          where: { id, companyId },
          data: { name, email, role, isActive, passwordHash },
          select: this.publicUserSelect,
        }),
      );
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  remove(id: string, companyId: string) {
    return this.update(id, companyId, { isActive: false });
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

  private handlePrismaError(error: unknown): never {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      if (error.code === 'P2002') {
        throw new ConflictException(
          'Já existe um usuário cadastrado com este e-mail.',
        );
      }
      if (error.code === 'P2003') {
        throw new NotFoundException('Empresa não encontrada.');
      }
      if (error.code === 'P2025') {
        throw new NotFoundException('Usuário não encontrado.');
      }
    }
    throw error;
  }
}

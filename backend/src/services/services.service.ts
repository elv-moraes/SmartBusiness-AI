import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateServiceDto,
  UpdateServiceDto,
  ListServicesDto,
} from './dto/service.dto';

const fields = {
  id: true,
  name: true,
  price: true,
  durationMinutes: true,
  isActive: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ServiceSelect;

function view(row: Prisma.ServiceGetPayload<{ select: typeof fields }>) {
  return { ...row, price: row.price.toFixed(2) };
}

function handleConflict(error: unknown): never {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  ) {
    throw new ConflictException('Já existe um serviço com este nome.');
  }
  throw error;
}

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  create(
    actor: JwtPayload,
    { name, price, durationMinutes }: CreateServiceDto,
  ) {
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        return view(
          await tx.service.create({
            data: { companyId, name, price, durationMinutes },
            select: fields,
          }),
        );
      },
    ).catch(handleConflict);
  }

  findAll(
    actor: JwtPayload,
    { page, limit, search, isActive }: ListServicesDto,
  ) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
      const where: Prisma.ServiceWhereInput = {
        companyId,
        isActive,
        name: search
          ? { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' }
          : undefined,
      };
      const rows = await tx.service.findMany({
        where,
        select: fields,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.service.count({ where });
      return {
        data: rows.map(view),
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }

  findOne(actor: JwtPayload, id: string) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
      const row = await tx.service.findFirst({
        where: { id, companyId },
        select: fields,
      });
      if (!row) throw new NotFoundException('Serviço não encontrado.');
      return view(row);
    });
  }

  update(
    actor: JwtPayload,
    id: string,
    { version, name, price, durationMinutes, isActive }: UpdateServiceDto,
  ) {
    if ([name, price, durationMinutes, isActive].every((v) => v === undefined))
      throw new BadRequestException('Informe ao menos um campo para alterar.');
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        const [row] = await tx.service.updateManyAndReturn({
          where: { companyId, id, version },
          data: {
            name,
            price,
            durationMinutes,
            isActive,
            version: { increment: 1 },
          },
          select: fields,
        });
        if (row) return view(row);
        if (
          !(await tx.service.findFirst({
            where: { id, companyId },
            select: { id: true },
          }))
        )
          throw new NotFoundException('Serviço não encontrado.');
        throw new ConflictException(
          'Versão desatualizada. Recarregue o serviço.',
        );
      },
    ).catch(handleConflict);
  }
}

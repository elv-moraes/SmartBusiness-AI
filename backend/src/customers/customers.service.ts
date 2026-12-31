import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, managementRead } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateCustomerDto,
  ListCustomersDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

// A list never includes free-form notes. Keep the tenant key internal.
const listFields = {
  id: true,
  name: true,
  email: true,
  phone: true,
  isActive: true,
  version: true,
} satisfies Prisma.CustomerSelect;
const detailFields = {
  ...listFields,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

const dayMs = 86_400_000;

function averageDaysBetweenPurchases(
  first: Date | null,
  last: Date | null,
  count: number,
) {
  if (!first || !last || count < 2) return null;
  // N purchases define N - 1 intervals, including same-day ones.
  // Round in hundredths of a day so exact ties such as 2.675 round up.
  const elapsedMs = last.getTime() - first.getTime();
  const hundredthDayMs = dayMs / 100;
  return Math.round(elapsedMs / (hundredthDayMs * (count - 1))) / 100;
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  create(actor: JwtPayload, dto: CreateCustomerDto) {
    const { name, email, phone, notes } = dto;
    return withActor(this.prisma, actor, manageAccess, (tx, companyId) =>
      tx.customer.create({
        data: { companyId, name, email, phone, notes },
        select: detailFields,
      }),
    );
  }

  findAll(actor: JwtPayload, query: ListCustomersDto) {
    const { page, limit, search, isActive } = query;
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        const where: Prisma.CustomerWhereInput = {
          companyId,
          isActive,
          // The search box accepts literal names, not SQL wildcard patterns.
          name: search
            ? {
                contains: search.replace(/[\\%_]/g, '\\$&'),
                mode: 'insensitive',
              }
            : undefined,
        };
        const data = await tx.customer.findMany({
          where,
          select: listFields,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const total = await tx.customer.count({ where });
        return {
          data,
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
      },
    );
  }

  findOne(actor: JwtPayload, id: string) {
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        const customer = await tx.customer.findFirst({
          where: { companyId, id },
          select: detailFields,
        });
        if (!customer) throw new NotFoundException('Cliente não encontrado.');

        // Same snapshot as the profile. Cancelled receipts remain in history only.
        const purchases = await tx.sale.aggregate({
          where: { companyId, customerId: id, cancellation: { is: null } },
          _count: { _all: true },
          _sum: { total: true },
          _min: { createdAt: true },
          _max: { createdAt: true },
        });
        const count = purchases._count._all;
        const first = purchases._min.createdAt;
        const last = purchases._max.createdAt;
        return {
          ...customer,
          purchaseSummary: {
            count,
            total: purchases._sum.total?.toFixed(2) ?? '0.00',
            firstPurchaseAt: first,
            lastPurchaseAt: last,
            averageDaysBetweenPurchases: averageDaysBetweenPurchases(
              first,
              last,
              count,
            ),
            daysSinceLastPurchase: last
              ? Math.max(0, Math.floor((Date.now() - last.getTime()) / dayMs))
              : null,
          },
        };
      },
    );
  }

  async update(actor: JwtPayload, id: string, dto: UpdateCustomerDto) {
    const { name, email, phone, notes, isActive, version } = dto;
    if (
      [name, email, phone, notes, isActive].every(
        (value) => value === undefined,
      )
    ) {
      throw new BadRequestException('Informe ao menos um campo para alterar.');
    }
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        const [customer] = await tx.customer.updateManyAndReturn({
          where: { companyId, id, version },
          data: {
            name,
            email,
            phone,
            notes,
            isActive,
            version: { increment: 1 },
          },
          select: detailFields,
        });
        if (customer) return customer;
        const existing = await tx.customer.findFirst({
          where: { companyId, id },
          select: { id: true },
        });
        if (!existing) throw new NotFoundException('Cliente não encontrado.');
        throw new ConflictException(
          'Versão desatualizada. Recarregue o cliente.',
        );
      },
    );
  }
}

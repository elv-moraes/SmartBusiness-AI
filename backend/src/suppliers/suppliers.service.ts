import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, managementRead } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { stockAlertFilter } from '../stock-alerts/stock-alert-filter';
import type {
  CreateSupplierDto,
  ListSuppliersDto,
  ListSupplierProductsDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';

const listFields = {
  id: true,
  name: true,
  contactName: true,
  phone: true,
  email: true,
  isActive: true,
  version: true,
} satisfies Prisma.SupplierSelect;
const details = {
  ...listFields,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SupplierSelect;

function nameFilter(search?: string) {
  return search
    ? {
        contains: search.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive' as const,
      }
    : undefined;
}

function missingSupplier() {
  return new NotFoundException('Fornecedor não encontrado.');
}

// The caller owns the supplier row via INSERT or versioned UPDATE. Acquire
// product locks in a stable order so deactivation cannot race the new links.
async function addProducts(
  tx: Prisma.TransactionClient,
  companyId: string,
  supplier: { id: string; isActive: boolean },
  ids: string[] = [],
) {
  if (!ids.length) return;
  if (!supplier.isActive) throw new ConflictException('Fornecedor inativo.');
  const rows = await tx.$queryRaw<
    { active: boolean }[]
  >`SELECT is_active AS active
    FROM public.products WHERE company_id=${companyId}::uuid
      AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id FOR SHARE`;
  if (rows.length !== ids.length)
    throw new NotFoundException('Produto não encontrado.');
  if (rows.some((row) => !row.active))
    throw new ConflictException('Produto inativo.');
  const inserted = await tx.supplierProduct.createMany({
    data: ids.map((productId) => ({
      companyId,
      supplierId: supplier.id,
      productId,
    })),
    skipDuplicates: true,
  });
  if (inserted.count !== ids.length)
    throw new ConflictException('Produto já vinculado ao fornecedor.');
}

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  create(actor: JwtPayload, dto: CreateSupplierDto) {
    const { name, contactName, phone, email, notes, productIds } = dto;
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        const supplier = await tx.supplier.create({
          data: { companyId, name, contactName, phone, email, notes },
          select: details,
        });
        await addProducts(tx, companyId, supplier, productIds);
        return supplier;
      },
    );
  }

  findAll(actor: JwtPayload, query: ListSuppliersDto) {
    const { page, limit, search, isActive, productId } = query;
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        const where: Prisma.SupplierWhereInput = {
          companyId,
          isActive,
          name: nameFilter(search),
          supplierProducts: productId
            ? { some: { companyId, productId } }
            : undefined,
        };
        const data = await tx.supplier.findMany({
          where,
          select: listFields,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const total = await tx.supplier.count({ where });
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
        const supplier = await tx.supplier.findFirst({
          where: { id, companyId },
          select: details,
        });
        if (!supplier) throw missingSupplier();
        return supplier;
      },
    );
  }

  products(actor: JwtPayload, id: string, query: ListSupplierProductsDto) {
    const { page, limit, search, isActive, lowStockOnly } = query;
    return withActor(
      this.prisma,
      actor,
      managementRead,
      async (tx, companyId) => {
        if (lowStockOnly && isActive === false)
          throw new BadRequestException('Alertas exigem produtos ativos.');
        const supplier = await tx.supplier.findFirst({
          where: { id, companyId },
          select: { version: true },
        });
        if (!supplier) throw missingSupplier();
        const where: Prisma.ProductWhereInput = {
          companyId,
          name: nameFilter(search),
          supplierProducts: { some: { companyId, supplierId: id } },
          ...(lowStockOnly ? stockAlertFilter(tx) : { isActive }),
        };
        const data = await tx.product.findMany({
          where,
          select: {
            id: true,
            name: true,
            internalCode: true,
            isActive: true,
            stockQuantity: true,
            minimumStock: true,
          },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        const total = await tx.product.count({ where });
        return {
          supplierVersion: supplier.version,
          data,
          meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
        };
      },
    );
  }

  update(actor: JwtPayload, id: string, dto: UpdateSupplierDto) {
    const {
      name,
      contactName,
      email,
      phone,
      notes,
      isActive,
      version,
      addProductIds = [],
      removeProductIds = [],
    } = dto;
    return withActor(
      this.prisma,
      actor,
      manageAccess,
      async (tx, companyId) => {
        const fields = { name, contactName, email, phone, notes, isActive };
        if (
          !addProductIds.length &&
          !removeProductIds.length &&
          Object.values(fields).every((value) => value === undefined)
        ) {
          throw new BadRequestException(
            'Informe ao menos um campo ou vínculo para alterar.',
          );
        }
        const ids = [...addProductIds, ...removeProductIds].map((value) =>
          value.toLowerCase(),
        );
        if (new Set(ids).size !== ids.length)
          throw new BadRequestException('Informe cada produto uma única vez.');
        // A single version covers the profile and all pages of linked products.
        const [supplier] = await tx.supplier.updateManyAndReturn({
          where: { companyId, id, version },
          data: { ...fields, version: { increment: 1 } },
          select: details,
        });
        if (!supplier) {
          const current = await tx.supplier.findFirst({
            where: { companyId, id },
            select: { id: true },
          });
          if (!current) throw missingSupplier();
          throw new ConflictException(
            'Versão desatualizada. Recarregue o fornecedor.',
          );
        }
        if (removeProductIds.length) {
          const removed = await tx.supplierProduct.deleteMany({
            where: {
              companyId,
              supplierId: id,
              productId: { in: removeProductIds },
            },
          });
          if (removed.count !== removeProductIds.length)
            throw new NotFoundException('Vínculo com produto não encontrado.');
        }
        await addProducts(tx, companyId, supplier, addProductIds);
        return supplier;
      },
    );
  }
}

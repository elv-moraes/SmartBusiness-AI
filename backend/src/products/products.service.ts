import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import { Prisma, Product } from '../generated/prisma/client';
import {
  PrismaService,
  PrismaTransactionClient,
} from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { ListProductsDto } from './dto/list-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: JwtPayload, dto: CreateProductDto) {
    try {
      return await withActor(
        this.prisma,
        actor,
        manageAccess,
        async (tx, companyId) => {
          await this.requireCategory(tx, companyId, dto.categoryId);
          const product = await tx.product.create({
            data: {
              companyId,
              categoryId: dto.categoryId,
              name: dto.name,
              internalCode: dto.internalCode,
              purchasePrice: dto.purchasePrice,
              salePrice: dto.salePrice,
              minimumStock: dto.minimumStock,
              isActive: dto.isActive,
              stockQuantity: 0,
            },
          });
          return this.serialize(product);
        },
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  findAll(actor: JwtPayload, query: ListProductsDto) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
      const where: Prisma.ProductWhereInput = {
        companyId,
        categoryId: query.categoryId,
        isActive: query.isActive,
        ...(query.search
          ? {
              OR: [
                {
                  name: {
                    contains: query.search,
                    mode: 'insensitive' as const,
                  },
                },
                {
                  internalCode: {
                    contains: query.search,
                    mode: 'insensitive' as const,
                  },
                },
              ],
            }
          : {}),
      };
      const [data, total] = await Promise.all([
        tx.product.findMany({
          where,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        }),
        tx.product.count({ where }),
      ]);
      return {
        data: data.map((product) => this.serialize(product)),
        meta: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.ceil(total / query.limit),
        },
      };
    });
  }

  findOne(id: string, actor: JwtPayload) {
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) =>
      this.serialize(await this.requireProduct(tx, id, companyId)),
    );
  }

  async update(id: string, actor: JwtPayload, dto: UpdateProductDto) {
    try {
      return await withActor(
        this.prisma,
        actor,
        manageAccess,
        async (tx, companyId) => {
          // Preserve 404 for foreign IDs even when another supplied field conflicts.
          await this.requireProduct(tx, id, companyId);
          if (dto.categoryId !== undefined)
            await this.requireCategory(tx, companyId, dto.categoryId);
          const result = await tx.product.updateMany({
            where: { id, companyId, version: dto.version },
            data: {
              categoryId: dto.categoryId,
              name: dto.name,
              internalCode: dto.internalCode,
              purchasePrice: dto.purchasePrice,
              salePrice: dto.salePrice,
              minimumStock: dto.minimumStock,
              isActive: dto.isActive,
              version: { increment: 1 },
            },
          });
          if (result.count === 0) {
            await this.requireProduct(tx, id, companyId);
            throw new ConflictException(
              'Versão desatualizada. Recarregue o produto.',
            );
          }
          return this.serialize(await this.requireProduct(tx, id, companyId));
        },
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  private async requireCategory(
    tx: PrismaTransactionClient,
    companyId: string,
    id: string,
  ) {
    if (
      !(await tx.category.findFirst({
        where: { id, companyId },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException('Categoria não encontrada.');
    }
  }

  private async requireProduct(
    tx: PrismaTransactionClient,
    id: string,
    companyId: string,
  ) {
    const product = await tx.product.findFirst({ where: { id, companyId } });
    if (!product) throw new NotFoundException('Produto não encontrado.');
    return product;
  }

  private serialize(product: Product) {
    return {
      ...product,
      purchasePrice: product.purchasePrice?.toFixed(2) ?? null,
      salePrice: product.salePrice.toFixed(2),
    };
  }

  private handleError(error: unknown): never {
    if (typeof error === 'object' && error !== null && 'code' in error) {
      if (error.code === 'P2002')
        throw new ConflictException(
          'Código interno já cadastrado nesta empresa.',
        );
      if (error.code === 'P2003')
        throw new ConflictException(
          'Categoria indisponível. Recarregue os dados.',
        );
    }
    throw error;
  }
}

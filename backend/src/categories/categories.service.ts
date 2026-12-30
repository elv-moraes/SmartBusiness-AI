import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { manageAccess, readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import {
  PrismaService,
  PrismaTransactionClient,
} from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(actor: JwtPayload, createCategoryDto: CreateCategoryDto) {
    try {
      return await withActor(
        this.prisma,
        actor,
        manageAccess,
        (tx, companyId) => {
          return tx.category.create({
            data: {
              companyId,
              name: createCategoryDto.name,
            },
          });
        },
      );
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  findAll(actor: JwtPayload) {
    return withActor(this.prisma, actor, readAccess, (tx, companyId) => {
      return tx.category.findMany({
        where: {
          companyId,
        },
        orderBy: {
          name: 'asc',
        },
      });
    });
  }

  async findOne(id: string, actor: JwtPayload) {
    return withActor(this.prisma, actor, readAccess, (tx, companyId) => {
      return this.findOneInTransaction(tx, id, companyId);
    });
  }

  async update(
    id: string,
    actor: JwtPayload,
    updateCategoryDto: UpdateCategoryDto,
  ) {
    try {
      return await withActor(
        this.prisma,
        actor,
        manageAccess,
        async (tx, companyId) => {
          const result = await tx.category.updateMany({
            where: {
              id,
              companyId,
            },
            data: updateCategoryDto,
          });

          if (result.count === 0) {
            throw new NotFoundException('Categoria não encontrada.');
          }

          return this.findOneInTransaction(tx, id, companyId);
        },
      );
    } catch (error: unknown) {
      this.handlePrismaError(error);
    }
  }

  async remove(id: string, actor: JwtPayload): Promise<void> {
    try {
      await withActor(
        this.prisma,
        actor,
        manageAccess,
        async (tx, companyId) => {
          const result = await tx.category.deleteMany({
            where: {
              id,
              companyId,
            },
          });

          if (result.count === 0) {
            throw new NotFoundException('Categoria não encontrada.');
          }
        },
      );
    } catch (error: unknown) {
      if (this.hasPrismaErrorCode(error, 'P2003')) {
        throw new ConflictException(
          'Categoria vinculada a produtos não pode ser excluída.',
        );
      }
      throw error;
    }
  }

  private async findOneInTransaction(
    tx: PrismaTransactionClient,
    id: string,
    companyId: string,
  ) {
    const category = await tx.category.findFirst({
      where: {
        id,
        companyId,
      },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada.');
    }

    return category;
  }

  private handlePrismaError(error: unknown): never {
    if (this.hasPrismaErrorCode(error, 'P2002')) {
      throw new ConflictException(
        'Já existe uma categoria cadastrada com este nome nesta empresa.',
      );
    }

    throw error;
  }

  private hasPrismaErrorCode(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === code
    );
  }
}

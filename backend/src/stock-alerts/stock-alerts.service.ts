import { Injectable } from '@nestjs/common';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { stockAlertFilter } from './stock-alert-filter';
import { readAccess } from '../auth/permissions';
import { withActor } from '../auth/with-actor';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ListStockAlertsDto,
  type StockAlertStatus,
} from './dto/list-stock-alerts.dto';

function alertStatus(stockQuantity: number): StockAlertStatus {
  return stockQuantity === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK';
}

@Injectable()
export class StockAlertsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(actor: JwtPayload, query: ListStockAlertsDto) {
    const { page, limit, categoryId, status } = query;
    return withActor(this.prisma, actor, readAccess, async (tx, companyId) => {
      const where: Prisma.ProductWhereInput = {
        companyId,
        categoryId,
        ...stockAlertFilter(tx, status),
      };
      const products = await tx.product.findMany({
        where,
        select: {
          id: true,
          name: true,
          internalCode: true,
          categoryId: true,
          stockQuantity: true,
          minimumStock: true,
        },
        orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      });
      const total = await tx.product.count({ where });
      return {
        data: products.map(({ id, ...product }) => ({
          productId: id,
          ...product,
          shortfall: product.minimumStock - product.stockQuantity,
          status: alertStatus(product.stockQuantity),
        })),
        meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      };
    });
  }
}

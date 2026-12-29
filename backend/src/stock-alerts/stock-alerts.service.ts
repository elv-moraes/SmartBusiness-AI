import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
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

  findAll(companyId: string, query: ListStockAlertsDto) {
    const { page, limit, categoryId, status } = query;
    return this.prisma.withCompanyContext(
      companyId,
      async (tx) => {
        // Zero is the default for products without a configured alert.
        const where: Prisma.ProductWhereInput = {
          companyId,
          categoryId,
          isActive: true,
          minimumStock: { gt: 0 },
          stockQuantity:
            status === 'OUT_OF_STOCK'
              ? 0
              : {
                  lte: tx.product.fields.minimumStock,
                  gt: status === 'LOW_STOCK' ? 0 : undefined,
                },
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
      },
      // A concurrent stock movement must not change the count mid-response.
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}

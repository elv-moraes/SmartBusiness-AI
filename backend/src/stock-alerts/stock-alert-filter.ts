import type { Prisma } from '../generated/prisma/client';
import type { StockAlertStatus } from './dto/list-stock-alerts.dto';

// The alert list and supplier catalog use the same threshold, including equality.
export function stockAlertFilter(
  tx: Prisma.TransactionClient,
  status?: StockAlertStatus,
): Prisma.ProductWhereInput {
  return {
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
}

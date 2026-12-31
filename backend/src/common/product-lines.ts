import { BadRequestException } from '@nestjs/common';
import type { ProductLineDto } from './dto/product-line.dto';

export function normalizedLines(items: ProductLineDto[]) {
  const lines = items.map(({ productId, quantity }) => ({
    productId: productId.toLowerCase(),
    quantity,
  }));
  if (new Set(lines.map((line) => line.productId)).size !== lines.length) {
    throw new BadRequestException('Informe cada produto uma única vez.');
  }
  return lines.sort((a, b) => a.productId.localeCompare(b.productId));
}

export function sameLines(a: ProductLineDto[], b: ProductLineDto[]) {
  return (
    a.length === b.length &&
    a.every(
      ({ productId, quantity }, i) =>
        productId === b[i].productId && quantity === b[i].quantity,
    )
  );
}

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ProductLineDto } from '../common/dto/product-line.dto';

export interface LockedProduct {
  id: string;
  name: string;
  price: string;
  active: boolean;
}

// Inputs are validated decimal strings. A 100-item sale can exceed both
// Number.MAX_SAFE_INTEGER in cents and the default Decimal precision.
export function cents(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function money(value: bigint) {
  return (
    (value / 100n).toString() + '.' + (value % 100n).toString().padStart(2, '0')
  );
}

export function priceSale(
  lines: ProductLineDto[],
  products: LockedProduct[],
  discount: bigint,
  servicePrice = 0n,
) {
  const byId = new Map(products.map((p) => [p.id, p]));
  if (byId.size !== lines.length)
    throw new NotFoundException('Produto não encontrado.');
  let subtotal = servicePrice;
  const items = lines.map(({ productId, quantity }) => {
    const product = byId.get(productId);
    if (!product) throw new NotFoundException('Produto não encontrado.');
    if (!product.active)
      throw new ConflictException('Produto inativo não pode ser vendido.');
    const unit = cents(product.price);
    const amount = unit * BigInt(quantity);
    subtotal += amount;
    return {
      productId,
      quantity,
      productName: product.name,
      unitPrice: money(unit),
      lineTotal: money(amount),
    };
  });
  if (discount > subtotal)
    throw new BadRequestException('Desconto superior ao subtotal.');
  return {
    items,
    amounts: {
      subtotal: money(subtotal),
      discount: money(discount),
      total: money(subtotal - discount),
    },
  };
}

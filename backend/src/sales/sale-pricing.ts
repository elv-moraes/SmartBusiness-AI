import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { SaleLineDto } from './dto/sale.dto';

export interface LockedProduct {
  id: string;
  name: string;
  price: string;
  active: boolean;
}

export function normalizedLines(items: SaleLineDto[]) {
  const lines = items.map(({ productId, quantity }) => ({
    productId: productId.toLowerCase(),
    quantity,
  }));
  if (new Set(lines.map((line) => line.productId)).size !== lines.length) {
    throw new BadRequestException('Informe cada produto uma única vez.');
  }
  return lines.sort((a, b) => a.productId.localeCompare(b.productId));
}

export function sameLines(a: SaleLineDto[], b: SaleLineDto[]) {
  return (
    a.length === b.length &&
    a.every(
      ({ productId, quantity }, i) =>
        productId === b[i].productId && quantity === b[i].quantity,
    )
  );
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
  lines: SaleLineDto[],
  products: LockedProduct[],
  discount: bigint,
) {
  const byId = new Map(products.map((p) => [p.id, p]));
  if (byId.size !== lines.length)
    throw new NotFoundException('Produto não encontrado.');
  let subtotal = 0n;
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

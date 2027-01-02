import { normalizedLines, sameLines } from '../common/product-lines';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { cents, money, priceSale } from './sale-pricing';

describe('Sale pricing', () => {
  const lines = [
    { productId: 'a', quantity: 3 },
    { productId: 'b', quantity: 2 },
  ];
  const products = [
    { id: 'b', name: 'Suco', price: '1.05', active: true },
    { id: 'a', name: 'Pão', price: '0.10', active: true },
  ];
  it('snapshots catalog names and prices by ID, independently of result order', () => {
    expect(priceSale(lines, products, 5n)).toEqual({
      items: [
        {
          ...lines[0],
          productName: 'Pão',
          unitPrice: '0.10',
          lineTotal: '0.30',
        },
        {
          ...lines[1],
          productName: 'Suco',
          unitPrice: '1.05',
          lineTotal: '2.10',
        },
      ],
      amounts: { subtotal: '2.40', discount: '0.05', total: '2.35' },
    });
  });
  it('prices a service without requiring any product or stock entry', () => {
    expect(priceSale([], [], 99n, 3990n)).toEqual({
      items: [],
      amounts: { subtotal: '39.90', discount: '0.99', total: '38.91' },
    });
    expect(priceSale([], [], 0n, 0n).amounts.total).toBe('0.00');
  });
  it('applies one fixed discount to the service plus selected materials', () => {
    expect(priceSale(lines, products, 4000n, 3990n).amounts).toEqual({
      subtotal: '42.30',
      discount: '40.00',
      total: '2.30',
    });
    expect(() => priceSale(lines, products, 4231n, 3990n)).toThrow(
      BadRequestException,
    );
  });
  it('keeps every cent at the maximum price and 32-bit quantity', () => {
    const sum = priceSale(
      [{ productId: 'a', quantity: 2147483647 }],
      [{ ...products[1], price: '9999999999.99' }],
      1n,
    );
    expect(sum.amounts.total).toBe(money(999999999999n * 2147483647n - 1n));
    expect(cents(sum.amounts.total)).toBe(2147483646997852516352n);
  });
  it('permits a full discount without a negative total', () => {
    expect(priceSale(lines, products, 240n).amounts.total).toBe('0.00');
    expect(() => priceSale(lines, products, 241n)).toThrow(BadRequestException);
  });
  it('rejects inactive products and hides foreign ones', () => {
    expect(() =>
      priceSale(lines, [products[0], { ...products[1], active: false }], 0n),
    ).toThrow(ConflictException);
    expect(() => priceSale(lines, [products[0]], 0n)).toThrow(
      NotFoundException,
    );
  });
  it('normalizes order and UUID casing, rejects repeated items', () => {
    expect(
      sameLines(
        normalizedLines([lines[1], { productId: 'A', quantity: 3 }]),
        lines,
      ),
    ).toBe(true);
    expect(sameLines([{ ...lines[0], quantity: 2 }, lines[1]], lines)).toBe(
      false,
    );
    expect(() =>
      normalizedLines([...lines, { productId: 'A', quantity: 1 }]),
    ).toThrow(BadRequestException);
  });
});

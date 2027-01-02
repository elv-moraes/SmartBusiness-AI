import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ProductLineDto } from '../common/dto/product-line.dto';
import { sameLines } from '../common/product-lines';
import type { Sale } from '../generated/prisma/client';
import type { PrismaTransactionClient } from '../prisma/prisma.service';
import { cents } from './sale-pricing';

export type SaleOrder = { discount: bigint } & (
  | { appointmentId: null; customerId: string | null; lines: ProductLineDto[] }
  | { appointmentId: string; materialProductIds: string[] }
);

// Both product lists are ordered by UUID. A replay checks the original
// request, never the current catalog, stock or customer status.
export function matchesOrder(
  order: SaleOrder,
  previous: Sale & { items: ProductLineDto[] },
) {
  if (
    order.appointmentId !== previous.appointmentId ||
    order.discount !== cents(previous.discount.toFixed(2))
  )
    return false;
  if (order.appointmentId === null)
    return (
      order.customerId === previous.customerId &&
      sameLines(order.lines, previous.items)
    );
  return (
    order.materialProductIds.length === previous.items.length &&
    order.materialProductIds.every(
      (id, index) => previous.items[index].productId === id,
    )
  );
}

export async function resolveOrder(
  tx: PrismaTransactionClient,
  companyId: string,
  order: SaleOrder,
) {
  const { appointmentId } = order;
  if (appointmentId === null) {
    const { customerId, lines } = order;
    if (customerId) {
      const [customer] = await tx.$queryRaw<{ active: boolean }[]>`
        SELECT is_active AS active FROM public.customers
        WHERE company_id = ${companyId}::uuid AND id = ${customerId}::uuid
        FOR SHARE
      `;
      if (!customer) throw new NotFoundException('Cliente não encontrado.');
      if (!customer.active) throw new ConflictException('Cliente inativo.');
    }
    return { customerId, lines, servicePrice: 0n };
  }

  // Serialize different keys for one appointment, including a concurrent
  // completion. Read the committed sale and usage only after acquiring the lock.
  const [booking] = await tx.$queryRaw<
    { customerId: string; status: string; price: string }[]
  >`
    SELECT customer_id AS "customerId", status::text, price::text
    FROM public.appointments
    WHERE company_id = ${companyId}::uuid AND id = ${appointmentId}::uuid
    FOR UPDATE
  `;
  if (!booking) throw new NotFoundException('Atendimento não encontrado.');
  if (booking.status !== 'COMPLETED')
    throw new ConflictException(
      'Somente atendimentos concluídos podem ser cobrados.',
    );
  const existing = await tx.sale.findFirst({
    where: { companyId, appointmentId },
    select: { id: true },
  });
  if (existing) throw new ConflictException('Atendimento já faturado.');

  const ids = order.materialProductIds;
  const lines = ids.length
    ? await tx.stockMovement.findMany({
        where: {
          companyId,
          appointmentId,
          type: 'SERVICE_USAGE',
          productId: { in: ids },
        },
        orderBy: { productId: 'asc' },
        select: { productId: true, quantity: true },
      })
    : [];
  if (lines.length !== ids.length)
    throw new BadRequestException(
      'Informe apenas materiais consumidos neste atendimento.',
    );
  return {
    customerId: booking.customerId,
    lines,
    servicePrice: cents(booking.price),
  };
}

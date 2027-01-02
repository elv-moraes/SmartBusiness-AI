BEGIN;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "appointment_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "sales_company_id_appointment_id_key" ON "sales"("company_id", "appointment_id");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_company_id_appointment_id_fkey" FOREIGN KEY ("company_id", "appointment_id") REFERENCES "appointments"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- A completed appointment is immutable. Use its original terms even when
-- the customer or catalog entry has since been deactivated. Check the full
-- price after all optional material lines have been inserted.
CREATE FUNCTION public.check_appointment_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.company_id = NEW.company_id AND a.id = NEW.appointment_id
      AND a.status = 'COMPLETED' AND a.customer_id = NEW.customer_id
      AND NEW.subtotal = a.price + (
        SELECT COALESCE(sum(i.line_total), 0) FROM public.sale_items i
        WHERE i.company_id = NEW.company_id AND i.sale_id = NEW.id
      )
  ) THEN
    RAISE EXCEPTION 'Billing requires the completed appointment, customer and correct subtotal'
      USING ERRCODE = '23514', CONSTRAINT = 'appointment_sale_terms';
  END IF;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER appointment_sale_terms
  AFTER INSERT ON public.sales DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.appointment_id IS NOT NULL)
  EXECUTE FUNCTION public.check_appointment_sale();

-- Each charged material must be the original debit in full, inserted with
-- the sale. Bound the running total even if constraints were set IMMEDIATE.
CREATE FUNCTION public.check_billed_material() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  bill record;
BEGIN
  SELECT s.appointment_id, s.xmin AS inserted, s.subtotal INTO STRICT bill
    FROM public.sales s WHERE s.company_id = NEW.company_id AND s.id = NEW.sale_id;
  IF bill.appointment_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF bill.inserted <> NEW.xmin OR NOT EXISTS (
    SELECT 1 FROM public.stock_movements m
    JOIN public.appointments a ON a.company_id = m.company_id AND a.id = m.appointment_id
    JOIN public.products p ON p.company_id = m.company_id AND p.id = m.product_id
    WHERE m.company_id = NEW.company_id AND m.appointment_id = bill.appointment_id
      AND m.type = 'SERVICE_USAGE' AND m.product_id = NEW.product_id AND m.quantity = NEW.quantity
      AND p.is_active AND p.name = NEW.product_name AND p.sale_price = NEW.unit_price
      AND a.price + (
        SELECT sum(i.line_total) FROM public.sale_items i
        WHERE i.company_id = NEW.company_id AND i.sale_id = NEW.sale_id
      ) <= bill.subtotal
  ) THEN
    RAISE EXCEPTION 'Billed item must match the original consumption and current price'
      USING ERRCODE = '23514', CONSTRAINT = 'billed_material_matches_usage';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER billed_material_matches_usage AFTER INSERT ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.check_billed_material();

REVOKE EXECUTE ON FUNCTION public.check_appointment_sale(),
  public.check_billed_material() FROM PUBLIC, smartbusiness_app;

-- A sale linked to an appointment must never create a second debit. A
-- physical return can use the original SERVICE_USAGE via the sale item FK.
CREATE OR REPLACE FUNCTION public.check_sale_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.sale_cancellations c
    WHERE c.company_id = NEW.company_id AND c.sale_id = NEW.sale_id
  ) THEN
    RAISE EXCEPTION 'Sale already cancelled'
      USING ERRCODE = '23514', CONSTRAINT = 'sale_movements_closed';
  END IF;

  IF NEW.type = 'SALE' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.sale_items i
      JOIN public.sales s ON s.company_id = i.company_id AND s.id = i.sale_id
      WHERE i.company_id = NEW.company_id AND i.sale_id = NEW.sale_id
        AND i.product_id = NEW.product_id AND i.quantity = NEW.quantity
        AND s.appointment_id IS NULL AND s.created_by_user_id = NEW.created_by_user_id
    ) THEN
      RAISE EXCEPTION 'Sale debit does not match the item or author'
        USING ERRCODE = '23514', CONSTRAINT = 'sale_debit_matches_item';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.stock_movements m
    WHERE m.company_id = NEW.company_id AND m.sale_id = NEW.sale_id
      AND m.product_id = NEW.product_id AND m.type = 'SALE' AND m.quantity >= NEW.quantity
  ) AND NOT EXISTS (
    SELECT 1 FROM public.sales s
    JOIN public.stock_movements m
      ON m.company_id = s.company_id AND m.appointment_id = s.appointment_id
    WHERE s.company_id = NEW.company_id AND s.id = NEW.sale_id
      AND m.product_id = NEW.product_id AND m.type = 'SERVICE_USAGE' AND m.quantity >= NEW.quantity
  ) THEN
    RAISE EXCEPTION 'Sale return exceeds the recorded debit'
      USING ERRCODE = '23514', CONSTRAINT = 'sale_return_within_debit';
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;

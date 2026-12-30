BEGIN;

-- The existing composite FK identifies the sale line. Also bind its debit
-- to the quantity and author, and bound a return by the actual debit.
CREATE FUNCTION public.check_sale_movement() RETURNS trigger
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
        AND s.created_by_user_id = NEW.created_by_user_id
    ) THEN
      RAISE EXCEPTION 'Sale debit does not match the item or author'
        USING ERRCODE = '23514', CONSTRAINT = 'sale_debit_matches_item';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.stock_movements m
    WHERE m.company_id = NEW.company_id AND m.sale_id = NEW.sale_id
      AND m.product_id = NEW.product_id AND m.type = 'SALE' AND m.quantity >= NEW.quantity
  ) THEN
    RAISE EXCEPTION 'Sale return exceeds the recorded debit'
      USING ERRCODE = '23514', CONSTRAINT = 'sale_return_within_debit';
  END IF;

  RETURN NEW;
END;
$$;

-- Returns precede the final cancellation record. At commit it must exist
-- and belong to the operator who recorded the returned quantities.
CREATE FUNCTION public.check_sale_return_cancellation() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sale_cancellations c
    WHERE c.company_id = NEW.company_id AND c.sale_id = NEW.sale_id
      AND c.created_by_user_id = NEW.created_by_user_id
      -- Compare only these pending inserts. A cancellation committed by
      -- another connection during the wait cannot validate this return.
      AND c.xmin = NEW.xmin
  ) THEN
    RAISE EXCEPTION 'Sale return requires a matching cancellation'
      USING ERRCODE = '23514', CONSTRAINT = 'sale_return_requires_cancellation';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_sale_movement(),
  public.check_sale_return_cancellation() FROM PUBLIC, smartbusiness_app;

CREATE TRIGGER check_sale_movement
  AFTER INSERT ON public.stock_movements
  FOR EACH ROW WHEN (NEW.sale_id IS NOT NULL)
  EXECUTE FUNCTION public.check_sale_movement();

CREATE CONSTRAINT TRIGGER sale_return_requires_cancellation
  AFTER INSERT ON public.stock_movements
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.type = 'SALE_RETURN')
  EXECUTE FUNCTION public.check_sale_return_cancellation();

COMMIT;

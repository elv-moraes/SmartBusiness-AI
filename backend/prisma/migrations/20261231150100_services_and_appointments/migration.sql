BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "appointment_id" UUID;

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "professional_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "service_name" VARCHAR(120) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "original_starts_at" TIMESTAMPTZ(3) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by_user_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "close_key" VARCHAR(128),
    "cancellation_reason" VARCHAR(500),

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "services_company_id_id_key" ON "services"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "services_company_id_name_key" ON "services"("company_id", "name");

-- CreateIndex
CREATE INDEX "appointments_company_id_starts_at_id_idx" ON "appointments"("company_id", "starts_at", "id");

-- CreateIndex
CREATE INDEX "appointments_company_id_customer_id_starts_at_id_idx" ON "appointments"("company_id", "customer_id", "starts_at", "id");

-- CreateIndex
CREATE INDEX "appointments_company_id_professional_id_starts_at_id_idx" ON "appointments"("company_id", "professional_id", "starts_at", "id");

-- CreateIndex
CREATE INDEX "appointments_company_id_service_id_starts_at_id_idx" ON "appointments"("company_id", "service_id", "starts_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_company_id_id_key" ON "appointments"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_company_id_idempotency_key_key" ON "appointments"("company_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_company_id_close_key_key" ON "appointments"("company_id", "close_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_company_id_appointment_id_product_id_key" ON "stock_movements"("company_id", "appointment_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_company_id_id_key" ON "users"("company_id", "id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_company_id_appointment_id_fkey" FOREIGN KEY ("company_id", "appointment_id") REFERENCES "appointments"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_company_id_customer_id_fkey" FOREIGN KEY ("company_id", "customer_id") REFERENCES "customers"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_company_id_professional_id_fkey" FOREIGN KEY ("company_id", "professional_id") REFERENCES "users"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_company_id_service_id_fkey" FOREIGN KEY ("company_id", "service_id") REFERENCES "services"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE public.services
  ADD CONSTRAINT services_name_check CHECK (name = btrim(name) AND length(name) >= 2 AND name !~ '[[:cntrl:]]'),
  ADD CONSTRAINT services_price_check CHECK (price >= 0 AND price <> 'NaN'),
  ADD CONSTRAINT services_duration_check CHECK (duration_minutes BETWEEN 1 AND 1440),
  ADD CONSTRAINT services_version_check CHECK (version > 0);

-- Adjacent bookings are allowed. Cancelled slots are immediately available.
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_professional_slot EXCLUDE USING gist
    (company_id WITH =, professional_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (status <> 'CANCELLED'),
  ADD CONSTRAINT appointments_customer_slot EXCLUDE USING gist
    (company_id WITH =, customer_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (status <> 'CANCELLED'),
  ADD CONSTRAINT appointments_terms_check CHECK (
    price >= 0 AND price <> 'NaN' AND length(btrim(service_name)) >= 2
    AND duration_minutes BETWEEN 1 AND 1440 AND version > 0
    AND isfinite(original_starts_at) AND isfinite(starts_at) AND isfinite(ends_at)
    AND ends_at = starts_at + duration_minutes * interval '1 minute'
  ),
  ADD CONSTRAINT appointments_keys_check CHECK (
    idempotency_key COLLATE "C" ~ '^[!-~]{1,128}$'
    AND (close_key IS NULL OR close_key COLLATE "C" ~ '^[!-~]{1,128}$')
  ),
  ADD CONSTRAINT appointments_state_check CHECK (
    (status = 'SCHEDULED' AND closed_at IS NULL AND close_key IS NULL AND cancellation_reason IS NULL)
    OR (closed_at IS NOT NULL AND close_key IS NOT NULL AND (
      (status = 'COMPLETED' AND cancellation_reason IS NULL AND closed_at >= starts_at)
      OR (status = 'CANCELLED' AND cancellation_reason IS NOT NULL AND length(btrim(cancellation_reason)) >= 2)
    ))
  );

ALTER TABLE public.stock_movements
  DROP CONSTRAINT stock_movements_balance_check,
  ADD CONSTRAINT stock_movements_balance_check CHECK (
    (type IN ('ENTRY', 'ADJUSTMENT_IN', 'RETURN', 'SALE_RETURN')
      AND new_quantity::bigint = previous_quantity::bigint + quantity::bigint)
    OR (type IN ('ADJUSTMENT_OUT', 'LOSS', 'SALE', 'SERVICE_USAGE')
      AND new_quantity::bigint = previous_quantity::bigint - quantity::bigint)
  ),
  ADD CONSTRAINT stock_movements_appointment_check CHECK (
    (appointment_id IS NOT NULL) = (type = 'SERVICE_USAGE')
  );

-- The completion and every material debit must come from one transaction.
CREATE FUNCTION public.check_service_usage() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.company_id = NEW.company_id AND a.id = NEW.appointment_id
      AND a.status = 'COMPLETED' AND a.updated_by_user_id = NEW.created_by_user_id
      AND a.xmin = NEW.xmin
  ) THEN
    RAISE EXCEPTION 'Material debit requires a matching completion'
      USING ERRCODE = '23514', CONSTRAINT = 'service_usage_requires_completion';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_service_usage() FROM PUBLIC, smartbusiness_app;
CREATE TRIGGER check_service_usage AFTER INSERT ON public.stock_movements
  FOR EACH ROW WHEN (NEW.appointment_id IS NOT NULL)
  EXECUTE FUNCTION public.check_service_usage();

CREATE FUNCTION public.guard_appointment_change() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF OLD.status <> 'SCHEDULED' OR NEW.version <> OLD.version + 1
     OR (NEW.status <> 'SCHEDULED' AND NEW.starts_at <> OLD.starts_at) THEN
    RAISE EXCEPTION 'Invalid appointment transition'
      USING ERRCODE = '23514', CONSTRAINT = 'appointment_transition';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.guard_appointment_change() FROM PUBLIC, smartbusiness_app;
CREATE TRIGGER guard_appointment_change BEFORE UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.guard_appointment_change();

REVOKE ALL PRIVILEGES ON public.services, public.appointments FROM PUBLIC, smartbusiness_app;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY services_select ON public.services FOR SELECT TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY services_insert ON public.services FOR INSERT TO smartbusiness_app
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY services_update ON public.services FOR UPDATE TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE POLICY appointments_select ON public.appointments FOR SELECT TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY appointments_insert ON public.appointments FOR INSERT TO smartbusiness_app
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
    AND status = 'SCHEDULED' AND version = 1 AND original_starts_at = starts_at AND created_by_user_id = updated_by_user_id);
CREATE POLICY appointments_update ON public.appointments FOR UPDATE TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE (name, price, duration_minutes, is_active, version, updated_at)
    ON public.services TO smartbusiness_app;
GRANT SELECT, INSERT, UPDATE (starts_at, ends_at, status, version, updated_by_user_id, updated_at,
    closed_at, close_key, cancellation_reason) ON public.appointments TO smartbusiness_app;

COMMIT;

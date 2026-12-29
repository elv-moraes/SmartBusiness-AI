BEGIN;
-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "sale_id" UUID;

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "subtotal" DECIMAL(24,2) NOT NULL,
    "discount" DECIMAL(24,2) NOT NULL,
    "total" DECIMAL(24,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "company_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" VARCHAR(120) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(24,2) NOT NULL,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("company_id","sale_id","product_id")
);

-- CreateTable
CREATE TABLE "sale_cancellations" (
    "company_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_cancellations_pkey" PRIMARY KEY ("company_id","sale_id")
);

-- CreateIndex
CREATE INDEX "sales_company_id_created_at_id_idx" ON "sales"("company_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_company_id_id_key" ON "sales"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_company_id_idempotency_key_key" ON "sales"("company_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_items_company_id_product_id_idx" ON "sale_items"("company_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_cancellations_company_id_idempotency_key_key" ON "sale_cancellations"("company_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_company_id_sale_id_product_id_type_key" ON "stock_movements"("company_id", "sale_id", "product_id", "type");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_company_id_sale_id_product_id_fkey" FOREIGN KEY ("company_id", "sale_id", "product_id") REFERENCES "sale_items"("company_id", "sale_id", "product_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_company_id_sale_id_fkey" FOREIGN KEY ("company_id", "sale_id") REFERENCES "sales"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_company_id_product_id_fkey" FOREIGN KEY ("company_id", "product_id") REFERENCES "products"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sale_cancellations" ADD CONSTRAINT "sale_cancellations_company_id_sale_id_fkey" FOREIGN KEY ("company_id", "sale_id") REFERENCES "sales"("company_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE public.sales
  ADD CONSTRAINT sales_amounts_check CHECK (
    subtotal <> 'NaN' AND discount >= 0 AND discount <= subtotal
    AND total = subtotal - discount
  ),
  ADD CONSTRAINT sales_key_check CHECK (idempotency_key COLLATE "C" ~ '^[!-~]{1,128}$');

ALTER TABLE public.sale_items
  ADD CONSTRAINT sale_items_amounts_check CHECK (
    quantity > 0 AND unit_price >= 0 AND unit_price <> 'NaN'
    AND line_total = quantity * unit_price
  ),
  ADD CONSTRAINT sale_items_name_check CHECK (length(btrim(product_name)) > 0);

ALTER TABLE public.sale_cancellations
  ADD CONSTRAINT sale_cancellations_reason_check CHECK (length(btrim(reason)) >= 2),
  ADD CONSTRAINT sale_cancellations_key_check CHECK (idempotency_key COLLATE "C" ~ '^[!-~]{1,128}$');

-- Preserve the old arithmetic checks and require a matching sale line for
-- both new movement types. Other movements always have a NULL sale_id.
ALTER TABLE public.stock_movements
  DROP CONSTRAINT stock_movements_balance_check,
  ADD CONSTRAINT stock_movements_balance_check CHECK (
    (type IN ('ENTRY', 'ADJUSTMENT_IN', 'RETURN', 'SALE_RETURN')
      AND new_quantity::bigint = previous_quantity::bigint + quantity::bigint)
    OR (type IN ('ADJUSTMENT_OUT', 'LOSS', 'SALE')
      AND new_quantity::bigint = previous_quantity::bigint - quantity::bigint)
  ),
  ADD CONSTRAINT stock_movements_sale_link_check CHECK (
    (sale_id IS NOT NULL) = (type IN ('SALE','SALE_RETURN'))
  );

-- Override broad default privileges before making the new tables visible.
REVOKE ALL ON public.sales, public.sale_items, public.sale_cancellations FROM PUBLIC, smartbusiness_app;
GRANT SELECT, INSERT ON public.sales, public.sale_items, public.sale_cancellations TO smartbusiness_app;

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY sales_select ON public.sales FOR SELECT TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY sales_insert ON public.sales FOR INSERT TO smartbusiness_app
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY sale_items_select ON public.sale_items FOR SELECT TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY sale_items_insert ON public.sale_items FOR INSERT TO smartbusiness_app
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

ALTER TABLE public.sale_cancellations ENABLE ROW LEVEL SECURITY;
CREATE POLICY sale_cancellations_select ON public.sale_cancellations FOR SELECT TO smartbusiness_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY sale_cancellations_insert ON public.sale_cancellations FOR INSERT TO smartbusiness_app
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

COMMIT;

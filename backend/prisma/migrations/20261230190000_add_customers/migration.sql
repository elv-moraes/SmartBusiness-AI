BEGIN;

CREATE TABLE public.customers (
    id UUID NOT NULL,
    company_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(254),
    phone VARCHAR(30),
    notes VARCHAR(1000),
    is_active BOOLEAN NOT NULL DEFAULT true,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP(3) NOT NULL,

    CONSTRAINT customers_pkey PRIMARY KEY (id),
    CONSTRAINT customers_name_check CHECK (name = btrim(name) AND length(name) >= 2 AND name !~ '[[:cntrl:]]'),
    CONSTRAINT customers_email_check CHECK (email IS NULL OR (email = btrim(email) AND email <> '' AND email !~ '[[:space:][:cntrl:]]')),
    CONSTRAINT customers_phone_check CHECK (phone IS NULL OR (phone = btrim(phone) AND phone ~ '^[+]?[0-9(). -]+$' AND length(regexp_replace(phone, '[^0-9]', '', 'g')) BETWEEN 7 AND 15)),
    CONSTRAINT customers_notes_check CHECK (notes IS NULL OR length(btrim(notes)) > 0),
    CONSTRAINT customers_version_check CHECK (version > 0),
    CONSTRAINT customers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX customers_company_id_id_key ON public.customers(company_id, id);
CREATE INDEX customers_company_id_name_id_idx ON public.customers(company_id, name, id);

-- Existing sales stay anonymous. A linked sale cannot cross company boundaries.
ALTER TABLE public.sales ADD COLUMN customer_id UUID;
ALTER TABLE public.sales ADD CONSTRAINT sales_company_id_customer_id_fkey
    FOREIGN KEY (company_id, customer_id) REFERENCES public.customers(company_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX sales_company_id_customer_id_created_at_id_idx ON public.sales(company_id, customer_id, created_at, id);

-- Replace default grants only after installing tenant isolation in this transaction.
REVOKE ALL PRIVILEGES ON TABLE public.customers FROM PUBLIC, smartbusiness_app;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY customers_select ON public.customers FOR SELECT TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY customers_insert ON public.customers FOR INSERT TO smartbusiness_app
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY customers_update ON public.customers FOR UPDATE TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE (name, email, phone, notes, is_active, version, updated_at)
    ON TABLE public.customers TO smartbusiness_app;

COMMIT;

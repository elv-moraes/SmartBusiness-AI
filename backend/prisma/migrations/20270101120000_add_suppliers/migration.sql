BEGIN;

CREATE TABLE public.suppliers (
    id UUID NOT NULL,
    company_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL,
    contact_name VARCHAR(120),
    email VARCHAR(254),
    phone VARCHAR(30),
    notes VARCHAR(1000),
    is_active BOOLEAN NOT NULL DEFAULT true,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP(3) NOT NULL,

    CONSTRAINT suppliers_pkey PRIMARY KEY (id),
    CONSTRAINT suppliers_name_check CHECK (name = btrim(name) AND length(name) >= 2 AND name !~ '[[:cntrl:]]'),
    CONSTRAINT suppliers_contact_name_check CHECK (contact_name IS NULL OR
        (contact_name = btrim(contact_name) AND contact_name <> '' AND contact_name !~ '[[:cntrl:]]')),
    CONSTRAINT suppliers_email_check CHECK (email IS NULL OR
        (email = btrim(email) AND email <> '' AND email !~ '[[:space:][:cntrl:]]')),
    CONSTRAINT suppliers_phone_check CHECK (phone IS NULL OR
        (phone = btrim(phone) AND phone ~ '^[+]?[0-9(). -]+$' AND length(regexp_replace(phone, '[^0-9]', '', 'g')) BETWEEN 7 AND 15)),
    CONSTRAINT suppliers_notes_check CHECK (notes IS NULL OR length(btrim(notes)) > 0),
    CONSTRAINT suppliers_version_check CHECK (version > 0),
    CONSTRAINT suppliers_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX suppliers_company_id_id_key ON public.suppliers(company_id, id);
CREATE INDEX suppliers_company_id_name_id_idx ON public.suppliers(company_id, name, id);

-- Both ends must belong to the tenant of the link, even for writes outside the API.
CREATE TABLE public.supplier_products (
    company_id UUID NOT NULL,
    supplier_id UUID NOT NULL,
    product_id UUID NOT NULL,
    CONSTRAINT supplier_products_pkey PRIMARY KEY (company_id, supplier_id, product_id),
    CONSTRAINT supplier_products_company_id_supplier_id_fkey FOREIGN KEY (company_id, supplier_id)
        REFERENCES public.suppliers(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT supplier_products_company_id_product_id_fkey FOREIGN KEY (company_id, product_id)
        REFERENCES public.products(company_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX supplier_products_company_id_product_id_supplier_id_idx
    ON public.supplier_products(company_id, product_id, supplier_id);

REVOKE ALL PRIVILEGES ON public.suppliers, public.supplier_products FROM PUBLIC, smartbusiness_app;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY suppliers_select ON public.suppliers FOR SELECT TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY suppliers_insert ON public.suppliers FOR INSERT TO smartbusiness_app
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY suppliers_update ON public.suppliers FOR UPDATE TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE POLICY supplier_products_select ON public.supplier_products FOR SELECT TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY supplier_products_insert ON public.supplier_products FOR INSERT TO smartbusiness_app
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY supplier_products_delete ON public.supplier_products FOR DELETE TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE (name, contact_name, email, phone, notes, is_active, version, updated_at)
    ON public.suppliers TO smartbusiness_app;
GRANT SELECT, INSERT, DELETE ON public.supplier_products TO smartbusiness_app;

COMMIT;

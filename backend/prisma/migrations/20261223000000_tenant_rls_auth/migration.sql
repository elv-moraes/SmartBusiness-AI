BEGIN;

-- The definer must be the non-runtime table owner. Fail before changing access
-- if a misconfigured CLI or a database with different ownership is used.
DO $check$
BEGIN
    IF current_user <> 'smartbusiness_migrate' OR EXISTS (
        SELECT FROM pg_catalog.pg_class
        WHERE oid IN ('public.users'::regclass, 'public.companies'::regclass)
          AND pg_catalog.pg_get_userbyid(relowner) <> current_user
    ) THEN
        RAISE EXCEPTION 'Run this migration as smartbusiness_migrate, owner of users and companies';
    END IF;
END
$check$;

-- The only pre-tenant query. Email is normalized by the API and globally unique.
CREATE FUNCTION public.auth_lookup_user_by_email(p_email text)
RETURNS TABLE (
    id uuid,
    company_id uuid,
    name text,
    email text,
    password_hash text,
    role public."UserRole"
)
LANGUAGE sql
STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
ROWS 1
AS $lookup$
    SELECT u.id, u.company_id, u.name, u.email, u.password_hash, u.role
    FROM public.users AS u
    WHERE u.email = p_email AND u.is_active
    LIMIT 1
$lookup$;

REVOKE ALL ON FUNCTION public.auth_lookup_user_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_lookup_user_by_email(text) TO smartbusiness_app;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_select ON public.users FOR SELECT TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY users_insert ON public.users FOR INSERT TO smartbusiness_app
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY users_update ON public.users FOR UPDATE TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
    WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
-- Defense in depth only. Deactivation uses UPDATE and there is no DELETE grant.
CREATE POLICY users_delete ON public.users FOR DELETE TO smartbusiness_app
    USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE POLICY companies_select ON public.companies FOR SELECT TO smartbusiness_app
    USING (id = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY companies_update ON public.companies FOR UPDATE TO smartbusiness_app
    USING (id = NULLIF(current_setting('app.company_id', true), '')::uuid)
    WITH CHECK (id = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- Replace broad default DML. Never return hashes from ordinary user queries.
REVOKE ALL PRIVILEGES ON TABLE public.users, public.companies FROM PUBLIC, smartbusiness_app;
GRANT SELECT (id, company_id, name, email, role, is_active, created_at, updated_at),
      INSERT, UPDATE (name, email, role, password_hash, is_active, updated_at)
    ON public.users TO smartbusiness_app;
GRANT SELECT, UPDATE (name, document, email, phone, updated_at)
    ON public.companies TO smartbusiness_app;

COMMIT;

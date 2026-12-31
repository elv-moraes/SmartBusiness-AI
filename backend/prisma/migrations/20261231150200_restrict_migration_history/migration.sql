-- Default grants on future tables can also reach Prisma's own history on
-- fresh databases. Schema-only replays in a shadow database may omit it.
DO $$
BEGIN
  IF pg_catalog.to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE public._prisma_migrations FROM PUBLIC, smartbusiness_app;
  END IF;
END;
$$;

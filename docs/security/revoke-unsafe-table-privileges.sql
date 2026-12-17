-- Manual hardening candidate, scoped to the four live tables reported by the
-- operator. This is NOT an automatically applied migration. Execute only after
-- capturing the actual ACLs and reviewing the current schema. All changes in
-- this single DO statement are transactional: an exception rolls them back.
-- It does not alter RLS, policies, SELECT/INSERT/UPDATE/DELETE or any data.
DO $hardening$
DECLARE
  t text;
  p text;
  before_service boolean[];
  after_service boolean[];
  table_ref text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rate_limit_hits', 'team_members', 'team_workflows', 'teams'] LOOP
    table_ref := format('%I.%I', 'public', t);

    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = t
        AND c.relkind IN ('r', 'p') AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Expected RLS-enabled table missing: %', table_ref;
    END IF;

    SELECT array_agg(has_table_privilege('service_role', table_ref, priv) ORDER BY ord)
      INTO before_service
    FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) WITH ORDINALITY AS x(priv, ord);

    EXECUTE format(
      'REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE %s FROM PUBLIC, anon, authenticated',
      table_ref
    );

    SELECT array_agg(has_table_privilege('service_role', table_ref, priv) ORDER BY ord)
      INTO after_service
    FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) WITH ORDINALITY AS x(priv, ord);
    IF before_service IS DISTINCT FROM after_service THEN
      RAISE EXCEPTION 'Service role DML privileges changed on %; rolling back', table_ref;
    END IF;

    FOREACH p IN ARRAY ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege('anon', table_ref, p)
        OR has_table_privilege('authenticated', table_ref, p) THEN
        RAISE EXCEPTION 'Privilege % remains inherited on %; rolling back', p, table_ref;
      END IF;
    END LOOP;
  END LOOP;
END
$hardening$;

-- Pre-launch security hardening; explicit operator action, not an auto migration.
-- One atomic DO statement. No row deletion or data changes. If any safety check
-- fails PostgreSQL rolls back ALL privilege and policy changes in this statement.
-- Save live ACLs and policy definitions first. Confirm rollback/recovery readiness.
-- Tested with an isolated synthetic PostgreSQL-compatible database, not Supabase.
DO $hardening$
DECLARE
  t text;
  p text;
  table_ref text;
  before_service boolean[];
  after_service boolean[];
  expected_policies integer;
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
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t) THEN
      RAISE EXCEPTION 'Unexpected policy on %; review before changing grants', table_ref;
    END IF;

    SELECT array_agg(has_table_privilege('service_role', table_ref, priv) ORDER BY ord)
      INTO before_service
    FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) WITH ORDINALITY AS x(priv, ord);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated', table_ref);
    SELECT array_agg(has_table_privilege('service_role', table_ref, priv) ORDER BY ord)
      INTO after_service
    FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) WITH ORDINALITY AS x(priv, ord);
    IF before_service IS DISTINCT FROM after_service THEN
      RAISE EXCEPTION 'Service role DML privileges changed on %; rolling back', table_ref;
    END IF;
    FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'] LOOP
      IF has_table_privilege('anon', table_ref, p) OR has_table_privilege('authenticated', table_ref, p) THEN
        RAISE EXCEPTION 'Privilege % remains inherited on %; rolling back', p, table_ref;
      END IF;
    END LOOP;
    FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] LOOP
      IF has_any_column_privilege('anon', table_ref, p) OR has_any_column_privilege('authenticated', table_ref, p) THEN
        RAISE EXCEPTION 'Column privilege % remains on %; rolling back', p, table_ref;
      END IF;
    END LOOP;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'collection_items' AND c.relrowsecurity)
    OR NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'collections' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'Expected collection tables or RLS missing';
  END IF;
  SELECT count(*) INTO expected_policies FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'collection_items'
      AND ((policyname = 'collection_items_insert_own' AND cmd = 'INSERT')
        OR (policyname = 'collection_items_update_own' AND cmd = 'UPDATE'));
  IF expected_policies <> 2 OR EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'collection_items'
      AND cmd IN ('ALL', 'INSERT', 'UPDATE')
      AND policyname NOT IN ('collection_items_insert_own', 'collection_items_update_own')
  ) THEN
    RAISE EXCEPTION 'Unexpected collection write policies; review before changing policies';
  END IF;
  IF EXISTS (SELECT 1 FROM public.collection_items i
    JOIN public.collections c ON c.id = i.collection_id WHERE i.user_id <> c.user_id) THEN
    RAISE EXCEPTION 'Mismatched collection ownership exists; review before proceeding';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.collections', 'SELECT') THEN
    RAISE EXCEPTION 'Authenticated users cannot read collections; review before proceeding';
  END IF;

  ALTER POLICY collection_items_insert_own ON public.collection_items
    WITH CHECK (
      (SELECT auth.uid()) = collection_items.user_id
      AND EXISTS (SELECT 1 FROM public.collections c
        WHERE c.id = collection_items.collection_id AND c.user_id = (SELECT auth.uid()))
    );
  ALTER POLICY collection_items_update_own ON public.collection_items
    USING ((SELECT auth.uid()) = collection_items.user_id)
    WITH CHECK (
      (SELECT auth.uid()) = collection_items.user_id
      AND EXISTS (SELECT 1 FROM public.collections c
        WHERE c.id = collection_items.collection_id AND c.user_id = (SELECT auth.uid()))
    );
END
$hardening$;

-- Verification only: every row should read true. No credentials or user rows.
SELECT 'no_unsafe_client_privileges' AS check_name,
       NOT EXISTS (
         SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relname IN ('rate_limit_hits', 'team_members', 'team_workflows', 'teams')
           AND (has_table_privilege('anon', c.oid, 'TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
             OR has_table_privilege('authenticated', c.oid, 'TRUNCATE, REFERENCES, TRIGGER, MAINTAIN'))
       ) AS passed
UNION ALL
SELECT 'plan_update_not_granted',
       NOT has_column_privilege('authenticated', 'public.profiles', 'plan_id', 'UPDATE')
UNION ALL
SELECT 'collection_owner_policies_present',
       2 = (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'
         AND tablename = 'collection_items'
         AND ((policyname = 'collection_items_insert_own' AND cmd = 'INSERT')
           OR (policyname = 'collection_items_update_own' AND cmd = 'UPDATE')));

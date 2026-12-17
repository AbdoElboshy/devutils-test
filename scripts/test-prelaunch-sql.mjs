import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// Synthetic PGlite fixture: no credentials, external data, network or Supabase.
// This is not a replacement for a restore drill or live provider integration.
const sql = await readFile(new URL("../docs/security/prelaunch-hardening.sql", import.meta.url), "utf8");
async function fixture(extraPolicy = false) {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE public.profiles (user_id uuid, plan_id text);
    CREATE TABLE public.rate_limit_hits (id int);
    CREATE TABLE public.team_members (id int);
    CREATE TABLE public.team_workflows (id int);
    CREATE TABLE public.teams (id int);
    ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.team_workflows ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
    GRANT ALL ON public.rate_limit_hits, public.team_members, public.team_workflows, public.teams
      TO anon, authenticated, service_role;
    CREATE TABLE public.collections (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    CREATE TABLE public.collection_items (collection_id uuid REFERENCES public.collections(id),
      user_id uuid NOT NULL, target_id text NOT NULL, PRIMARY KEY (collection_id, target_id));
    ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.collection_items ENABLE ROW LEVEL SECURITY;
    GRANT SELECT ON public.collections TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_items TO authenticated;
    CREATE POLICY collections_select_own ON public.collections FOR SELECT TO authenticated
      USING (auth.uid() = user_id);
    CREATE POLICY collection_items_select_own ON public.collection_items FOR SELECT TO authenticated
      USING (auth.uid() = user_id);
    CREATE POLICY collection_items_insert_own ON public.collection_items FOR INSERT TO authenticated
      WITH CHECK (auth.uid() = user_id);
    CREATE POLICY collection_items_update_own ON public.collection_items FOR UPDATE TO authenticated
      USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    INSERT INTO public.collections VALUES
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111'),
      ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222');
    ${extraPolicy ? 'CREATE POLICY unexpected ON public.teams FOR SELECT TO authenticated USING (true);' : ''}
  `);
  return db;
}
let db = await fixture();
try {
  await db.exec(sql);
  const { rows } = await db.query(`SELECT
    has_table_privilege('anon', 'public.teams', 'TRUNCATE') AS dangerous,
    has_table_privilege('authenticated', 'public.teams', 'MAINTAIN') AS maintain,
    has_table_privilege('service_role', 'public.teams', 'INSERT') AS service_insert`);
  assert.deepEqual(rows[0], { dangerous: false, maintain: false, service_insert: true });
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);`);
  await db.exec(`INSERT INTO public.collection_items VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'own');`);
  await assert.rejects(db.exec(`INSERT INTO public.collection_items VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'cross');`), /row-level security/i);
  await assert.rejects(db.exec(`UPDATE public.collection_items SET collection_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' WHERE target_id = 'own';`), /row-level security/i);
  await db.exec('RESET ROLE');
  // Idempotent on the reviewed policy/ACL structure.
  await db.exec(sql);
} finally { await db.close(); }

db = await fixture(true);
try {
  await assert.rejects(db.exec(sql), /Unexpected policy/);
  const { rows } = await db.query("SELECT has_table_privilege('anon', 'public.rate_limit_hits', 'TRUNCATE') AS remains");
  assert.equal(rows[0].remains, true, "later failure must roll back earlier revokes");
} finally { await db.close(); }
console.log("Prelaunch SQL synthetic tests passed: safe grants, own/cross-owner access and atomic rollback.");

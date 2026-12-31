import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
// Isolated synthetic DB; this does not establish real Supabase RLS or concurrency.
const db = new PGlite();
const sql = await readFile(new URL("../docs/security/pinned-reorder-candidate.sql", import.meta.url), "utf8");
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE public.pinned_tools (user_id uuid NOT NULL, tool_id text NOT NULL, sort_order integer NOT NULL CHECK (sort_order BETWEEN 0 AND 999), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,tool_id));
    ALTER TABLE public.pinned_tools ENABLE ROW LEVEL SECURITY;
    GRANT SELECT, UPDATE ON public.pinned_tools TO authenticated;
    CREATE POLICY select_own ON public.pinned_tools FOR SELECT TO authenticated USING (user_id = auth.uid());
    CREATE POLICY update_own ON public.pinned_tools FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
    INSERT INTO public.pinned_tools(user_id,tool_id,sort_order) VALUES
      ('11111111-1111-4111-8111-111111111111','a',0),('11111111-1111-4111-8111-111111111111','b',1),('11111111-1111-4111-8111-111111111111','c',2),
      ('22222222-2222-4222-8222-222222222222','private',0);
  `);
  await db.exec(sql);
  const acl = await db.query(`SELECT has_function_privilege('anon', 'public.devutils_reorder_pinned_v1(text[])', 'EXECUTE') AS anon_execute, has_function_privilege('authenticated', 'public.devutils_reorder_pinned_v1(text[])', 'EXECUTE') AS auth_execute`);
  assert.deepEqual(acl.rows[0], { anon_execute: false, auth_execute: true });
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);`);
  const reorder = await db.query(`SELECT public.devutils_reorder_pinned_v1(ARRAY['c','a']) AS changed`);
  assert.equal(reorder.rows[0].changed, 3);
  let rows = await db.query(`SELECT tool_id,sort_order FROM public.pinned_tools ORDER BY sort_order`);
  assert.deepEqual(rows.rows, [{ tool_id: "c", sort_order: 0 }, { tool_id: "a", sort_order: 1 }, { tool_id: "b", sort_order: 2 }]);
  for (const invalid of ["ARRAY['a','a']", "ARRAY['private']", "ARRAY['missing']", "ARRAY[]::text[]", "ARRAY['']"]) {
    await assert.rejects(db.query(`SELECT public.devutils_reorder_pinned_v1(${invalid})`));
  }
  rows = await db.query(`SELECT tool_id,sort_order FROM public.pinned_tools ORDER BY sort_order`);
  assert.deepEqual(rows.rows, [{ tool_id: "c", sort_order: 0 }, { tool_id: "a", sort_order: 1 }, { tool_id: "b", sort_order: 2 }]);
  await db.exec(`RESET ROLE; CREATE FUNCTION public.test_fail_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.tool_id = 'b' THEN RAISE EXCEPTION 'synthetic update failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER test_fail BEFORE UPDATE ON public.pinned_tools FOR EACH ROW EXECUTE FUNCTION public.test_fail_update(); SET ROLE authenticated;`);
  await assert.rejects(db.query(`SELECT public.devutils_reorder_pinned_v1(ARRAY['b','a','c'])`), /synthetic update failure/);
  rows = await db.query(`SELECT tool_id,sort_order FROM public.pinned_tools ORDER BY sort_order`);
  assert.deepEqual(rows.rows, [{ tool_id: "c", sort_order: 0 }, { tool_id: "a", sort_order: 1 }, { tool_id: "b", sort_order: 2 }]);
  await db.exec(`RESET ROLE`);
  const all = await db.query(`SELECT tool_id,sort_order FROM public.pinned_tools WHERE user_id = '22222222-2222-4222-8222-222222222222'`);
  assert.deepEqual(all.rows, [{ tool_id: "private", sort_order: 0 }]);
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','',false);`);
  await assert.rejects(db.query(`SELECT public.devutils_reorder_pinned_v1(ARRAY['a'])`), /Authentication required/);
  await db.exec(`RESET ROLE`);
  await assert.rejects(db.exec(sql), /already exists/);
  console.log("Pinned reorder SQL synthetic checks passed: caller scope, validation, ordering and statement rollback.");
} finally { await db.close(); }

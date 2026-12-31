-- Candidate only: requires separate operator review and explicit authorization.
-- Test and production share Supabase. Do NOT run automatically or as part of deploy.
-- CREATE (not REPLACE) deliberately fails if a function with this signature exists.
-- SECURITY INVOKER preserves the caller's existing table privileges and RLS.
BEGIN;
CREATE FUNCTION public.devutils_reorder_pinned_v1(p_tool_ids text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth
AS $function$
DECLARE
  owner_id uuid := auth.uid();
  n integer;
  changed integer;
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_tool_ids IS NULL OR cardinality(p_tool_ids) < 1 OR cardinality(p_tool_ids) > 50
    OR EXISTS (SELECT 1 FROM unnest(p_tool_ids) AS x(id) WHERE id IS NULL OR id = '' OR id <> btrim(id) OR char_length(id) > 200)
    OR (SELECT count(*) <> count(DISTINCT id) FROM unnest(p_tool_ids) AS x(id)) THEN
    RAISE EXCEPTION 'Invalid pinned tool list' USING ERRCODE = '22023';
  END IF;

  -- Serialize reorders of existing rows in deterministic order. No rows are
  -- deleted or inserted; concurrent pin/unpin operations can still require a
  -- refresh and are not claimed to be fully serialized by this function.
  PERFORM tool_id FROM public.pinned_tools WHERE user_id = owner_id ORDER BY tool_id FOR UPDATE;
  SELECT count(*) INTO n FROM public.pinned_tools WHERE user_id = owner_id;
  IF n > 1000 THEN RAISE EXCEPTION 'Too many pinned tools' USING ERRCODE = '22023'; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_tool_ids) AS requested(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.pinned_tools p WHERE p.user_id = owner_id AND p.tool_id = requested.id)
  ) THEN
    RAISE EXCEPTION 'Pinned list changed' USING ERRCODE = '22023';
  END IF;

  WITH requested AS (
    SELECT id, ord FROM unnest(p_tool_ids) WITH ORDINALITY AS x(id, ord)
  ), ranked AS (
    SELECT p.tool_id,
      (row_number() OVER (ORDER BY (r.ord IS NULL), r.ord, p.sort_order, p.created_at, p.tool_id) - 1)::integer AS new_order
    FROM public.pinned_tools p LEFT JOIN requested r ON r.id = p.tool_id
    WHERE p.user_id = owner_id
  )
  UPDATE public.pinned_tools p SET sort_order = ranked.new_order
    FROM ranked WHERE p.user_id = owner_id AND p.tool_id = ranked.tool_id;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END
$function$;
REVOKE ALL ON FUNCTION public.devutils_reorder_pinned_v1(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devutils_reorder_pinned_v1(text[]) TO authenticated;
COMMIT;

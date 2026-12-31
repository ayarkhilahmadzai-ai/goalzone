-- MANUAL STAGING ONLY. Requires a reviewed, populated allowlist from step 01.
-- Does not modify match rows. Do not execute against production without approval.
BEGIN;
LOCK TABLE public.goalzone_admins IN SHARE MODE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.goalzone_admins) THEN
    RAISE EXCEPTION 'No verified GoalZone admin configured; policies unchanged';
  END IF;
END $$;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.matches FROM PUBLIC, anon;
GRANT INSERT, UPDATE, DELETE ON public.matches TO authenticated;
REVOKE TRUNCATE ON public.matches FROM authenticated;

-- Replace the historical permissive policies and add restrictive guards.
-- Restrictive policies also protect against other permissive write policies
-- that may exist in the actual project's current schema.
DROP POLICY IF EXISTS matches_admin_insert ON public.matches;
DROP POLICY IF EXISTS matches_admin_update ON public.matches;
DROP POLICY IF EXISTS matches_admin_delete ON public.matches;
DROP POLICY IF EXISTS goalzone_admin_insert_guard ON public.matches;
DROP POLICY IF EXISTS goalzone_admin_update_guard ON public.matches;
DROP POLICY IF EXISTS goalzone_admin_delete_guard ON public.matches;

CREATE POLICY matches_admin_insert ON public.matches FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_goalzone_admin()));
CREATE POLICY matches_admin_update ON public.matches FOR UPDATE TO authenticated
  USING ((SELECT public.is_goalzone_admin())) WITH CHECK ((SELECT public.is_goalzone_admin()));
CREATE POLICY matches_admin_delete ON public.matches FOR DELETE TO authenticated
  USING ((SELECT public.is_goalzone_admin()));

CREATE POLICY goalzone_admin_insert_guard ON public.matches AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_goalzone_admin()));
CREATE POLICY goalzone_admin_update_guard ON public.matches AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.is_goalzone_admin())) WITH CHECK ((SELECT public.is_goalzone_admin()));
CREATE POLICY goalzone_admin_delete_guard ON public.matches AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.is_goalzone_admin()));
COMMIT;

-- MANUAL STAGING ONLY. Do not apply to production as part of a frontend release.
-- Run as the database owner in a separate test project.
BEGIN;
CREATE TABLE IF NOT EXISTS public.goalzone_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.goalzone_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.goalzone_admins FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_goalzone_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.goalzone_admins
    WHERE user_id = (SELECT auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.is_goalzone_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_goalzone_admin() TO authenticated;
COMMIT;
-- Provision verified administrator UUIDs via privileged database operations
-- before step 02. Do not commit any real UUIDs or credentials to Git.

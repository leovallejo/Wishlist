ALTER TABLE public.draw_state ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE;
INSERT INTO public.draw_state (id, started, started_at, locked) VALUES (1, FALSE, NULL, FALSE) ON CONFLICT (id) DO NOTHING;


-- Return only wish submitter IDs for the Participants count, without exposing wish text.
CREATE OR REPLACE FUNCTION public.get_wish_submission_user_ids()
RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  submitted_user_ids JSON;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to view participant submission status';
  END IF;

  SELECT COALESCE(json_agg(w.user_id), '[]'::JSON)
  INTO submitted_user_ids
  FROM public.wishes w;

  RETURN submitted_user_ids;
END;
$$;

REVOKE ALL ON FUNCTION public.get_wish_submission_user_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_wish_submission_user_ids() TO authenticated;
NOTIFY pgrst, 'reload schema';

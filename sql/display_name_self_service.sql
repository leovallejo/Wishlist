
-- Allow every signed-in user to change only their own display name.
CREATE OR REPLACE FUNCTION public.update_my_display_name(p_display_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  cleaned_display_name TEXT := btrim(p_display_name);
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to change your display name';
  END IF;

  IF cleaned_display_name IS NULL OR cleaned_display_name = '' OR char_length(cleaned_display_name) > 40 THEN
    RAISE EXCEPTION 'Display name must be between 1 and 40 characters';
  END IF;

  UPDATE public.profiles
  SET display_name = cleaned_display_name
  WHERE id = current_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Your profile could not be found';
  END IF;

  RETURN cleaned_display_name;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_display_name(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_display_name(TEXT) TO authenticated;
NOTIFY pgrst, 'reload schema';

-- Gift Exchange 2026 - Row Level Security Policies
-- Run this AFTER schema.sql and functions.sql
-- Safe to re-run: drops and recreates policies

-- -------------------------------------------------------------------
-- Enable RLS on all tables
-- -------------------------------------------------------------------
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE draw_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE wish_resets ENABLE ROW LEVEL SECURITY;

-- -------------------------------------------------------------------
-- profiles policies
-- -------------------------------------------------------------------

DROP POLICY IF EXISTS "Profiles are viewable by all authenticated users" ON profiles;
CREATE POLICY "Profiles are viewable by all authenticated users"
  ON profiles FOR SELECT
  TO authenticated
  USING (true);

-- Profile rows are created by the trusted auth.users trigger. Clients may
-- read profiles, but cannot self-assign organizer status or spoof email.
DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON profiles;
REVOKE INSERT, UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;

-- -------------------------------------------------------------------
-- wishes policies
-- -------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view their own wishes" ON wishes;
CREATE POLICY "Users can view their own wishes"
  ON wishes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Assigned giver can view receiver's wishes" ON wishes;
CREATE POLICY "Assigned giver can view receiver's wishes"
  ON wishes FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM assignments
      WHERE assignments.receiver_id = wishes.user_id
        AND assignments.giver_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert their own wishes" ON wishes;
DROP POLICY IF EXISTS "Users can insert their own wishes before draw" ON wishes;
CREATE POLICY "Users can insert their own wishes before draw"
  ON wishes FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );

DROP POLICY IF EXISTS "Users can update their own wishes before draw" ON wishes;
CREATE POLICY "Users can update their own wishes before draw"
  ON wishes FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );

DROP POLICY IF EXISTS "Users can delete their own wishes" ON wishes;
DROP POLICY IF EXISTS "Users can delete their own wishes before draw" ON wishes;
CREATE POLICY "Users can delete their own wishes before draw"
  ON wishes FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );

-- -------------------------------------------------------------------
-- draw_state policies
-- -------------------------------------------------------------------

DROP POLICY IF EXISTS "Draw state is viewable by all authenticated users" ON draw_state;
CREATE POLICY "Draw state is viewable by all authenticated users"
  ON draw_state FOR SELECT
  TO authenticated
  USING (true);

-- -------------------------------------------------------------------
-- assignments policies
-- -------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view their own assignment" ON assignments;
CREATE POLICY "Users can view their own assignment"
  ON assignments FOR SELECT
  TO authenticated
  USING (auth.uid() = giver_id);

-- -------------------------------------------------------------------
-- wish_resets policies
-- -------------------------------------------------------------------

DROP POLICY IF EXISTS "Only organizers can insert wish resets" ON wish_resets;
CREATE POLICY "Only organizers can insert wish resets"
  ON wish_resets FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reset_by AND EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND is_organizer = TRUE
  ));

DROP POLICY IF EXISTS "Users can view their own wish resets" ON wish_resets;
CREATE POLICY "Users can view their own wish resets"
  ON wish_resets FOR SELECT
  TO authenticated
  USING (auth.uid() = reset_by OR auth.uid() = reset_for);

DROP POLICY IF EXISTS "Organizers can view all wish resets" ON wish_resets;
CREATE POLICY "Organizers can view all wish resets"
  ON wish_resets FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND is_organizer = TRUE
  ));



-- Serialize wish edits with the draw-start update so an edit cannot race the draw.
CREATE OR REPLACE FUNCTION public.ensure_wishes_editable_before_draw()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  draw_has_started BOOLEAN;
BEGIN
  SELECT started
    INTO draw_has_started
    FROM public.draw_state
    WHERE id = 1
    FOR UPDATE;

  IF NOT FOUND OR COALESCE(draw_has_started, TRUE) THEN
    RAISE EXCEPTION 'Wishes can only be submitted or changed before the draw starts';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ensure_wishes_editable_before_draw ON public.wishes;
CREATE TRIGGER ensure_wishes_editable_before_draw
  BEFORE INSERT OR UPDATE ON public.wishes
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_wishes_editable_before_draw();

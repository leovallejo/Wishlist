-- Gift Exchange 2026 - Supabase RPC Functions
-- Run this AFTER schema.sql in the Supabase SQL Editor
-- Safe to re-run: uses CREATE OR REPLACE throughout

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -------------------------------------------------------------------
-- Function: start_draw()
-- Authenticated participant action. Generates a derangement, inserts all assignments,
-- marks draw_state as started.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_draw()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  participant_count INTEGER;
  giver_ids UUID[];
  receiver_ids UUID[];
  i INTEGER;
  j INTEGER;
  temp UUID;
  is_derangement BOOLEAN;
  attempts INTEGER := 0;
  max_attempts INTEGER := 1000;
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to start the draw';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = current_user_id
      AND LOWER(u.email) = 'lp.vallejo19@gmail.com'
  ) THEN
    RAISE EXCEPTION 'Only the admin can start the draw';
  END IF;

  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = TRUE) THEN
    RAISE EXCEPTION 'The draw has already started';
  END IF;

  SELECT COUNT(*) INTO participant_count
  FROM public.profiles p;

  IF participant_count < 2 THEN
    RAISE EXCEPTION 'At least 2 registered participants are required to start the draw';
  END IF;

  SELECT array_agg(p.id ORDER BY p.created_at) INTO giver_ids
  FROM public.profiles p;

  receiver_ids := giver_ids;
  WHILE attempts < max_attempts LOOP
    attempts := attempts + 1;
    FOR i IN REVERSE array_upper(receiver_ids, 1)..2 LOOP
      j := 1 + floor(random() * i)::INTEGER;
      temp := receiver_ids[i];
      receiver_ids[i] := receiver_ids[j];
      receiver_ids[j] := temp;
    END LOOP;

    is_derangement := TRUE;
    FOR i IN 1..array_upper(giver_ids, 1) LOOP
      IF giver_ids[i] = receiver_ids[i] THEN
        is_derangement := FALSE;
        EXIT;
      END IF;
    END LOOP;

    EXIT WHEN is_derangement;
  END LOOP;

  IF NOT is_derangement THEN
    FOR i IN 1..array_upper(giver_ids, 1) LOOP
      receiver_ids[i] := giver_ids[(i % array_upper(giver_ids, 1)) + 1];
    END LOOP;
  END IF;

  IF EXISTS (SELECT 1 FROM public.assignments) THEN
    RAISE EXCEPTION 'Assignments already exist. Clear them before starting a new draw.';
  END IF;

  UPDATE public.draw_state SET started = TRUE, started_at = NOW() WHERE id = 1;

  FOR i IN 1..array_upper(giver_ids, 1) LOOP
    INSERT INTO public.assignments (giver_id, receiver_id, locked)
    VALUES (giver_ids[i], receiver_ids[i], FALSE);
  END LOOP;

  RETURN json_build_object(
    'message', 'Draw started successfully',
    'participantCount', participant_count
  );
END;
$$;

-- --------------------------------------------------------------------- Function: draw_my_person()
-- Participant-only. Returns the authenticated user's assignment
-- (giftee name + 3 wishes), even after the assignment is locked.
-- Uses server-side logic and only returns the authenticated user's assignment.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.draw_my_person()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  receiver_id UUID;
  receiver_name TEXT;
  wish1 TEXT;
  wish2 TEXT;
  wish3 TEXT;
  assignment_locked BOOLEAN;
  draw_started BOOLEAN;
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  -- Check draw has started
  SELECT started INTO draw_started FROM public.draw_state WHERE id = 1;
  IF NOT draw_started THEN
    RAISE EXCEPTION 'The draw has not started yet';
  END IF;

  -- Get the user's assignment
  SELECT a.receiver_id, a.locked INTO receiver_id, assignment_locked
  FROM public.assignments a
  WHERE a.giver_id = current_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No assignment found for you';
  END IF;

-- Get receiver's profile
  SELECT p.display_name INTO receiver_name
  FROM public.profiles p
  WHERE p.id = receiver_id;

  -- Get receiver's wishes
  SELECT w.wish1, w.wish2, w.wish3 INTO wish1, wish2, wish3
  FROM public.wishes w
  WHERE w.user_id = receiver_id;

  RETURN json_build_object(
    'locked', COALESCE(assignment_locked, FALSE),
    'receiver', json_build_object(
      'id', receiver_id,
      'display_name', receiver_name
    ),
    'wishes', json_build_object(
      'wish1', wish1,
      'wish2', wish2,
      'wish3', wish3
    )
  );
END;
$$;

-- -------------------------------------------------------------------
-- Function: lock_draw()
-- Participant-only. Locks the authenticated user's assignment so it
-- cannot be changed.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lock_draw()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  assignment_locked BOOLEAN;
  receiver_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  -- Check if assignment exists and is not already locked
  SELECT a.locked, a.receiver_id INTO assignment_locked, receiver_id
  FROM public.assignments a
  WHERE a.giver_id = current_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No assignment found for you';
  END IF;

  IF assignment_locked THEN
    RETURN json_build_object(
      'locked', TRUE,
      'message', 'Draw already locked'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.wishes w WHERE w.user_id = receiver_id
  ) THEN
    RAISE EXCEPTION 'This person has not submitted wishes yet';
  END IF;

  -- Lock the assignment
  UPDATE public.assignments SET locked = TRUE WHERE giver_id = current_user_id;

  RETURN json_build_object(
    'locked', TRUE,
    'message', 'Draw locked successfully'
  );
END;
$$;

-- -------------------------------------------------------------------
-- Function: get_my_gift_status()
-- Returns the signed-in user's purchase status and whether their giver
-- has marked a gift purchased, without revealing the giver identity.
-- -------------------------------------------------------------------
ALTER TABLE public.assignments ADD COLUMN IF NOT EXISTS gift_status TEXT NOT NULL DEFAULT 'not_started';

CREATE OR REPLACE FUNCTION public.get_my_gift_status()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  my_gift_status TEXT := 'not_started';
  gift_for_me_status TEXT := 'not_started';
BEGIN
  SELECT CASE WHEN COALESCE(a.gift_bought, FALSE) THEN 'purchased'
              ELSE COALESCE(a.gift_status, 'not_started') END
  INTO my_gift_status
  FROM public.assignments a
  WHERE a.giver_id = current_user_id;

  SELECT CASE WHEN COALESCE(a.gift_bought, FALSE) THEN 'purchased'
              ELSE COALESCE(a.gift_status, 'not_started') END
  INTO gift_for_me_status
  FROM public.assignments a
  WHERE a.receiver_id = current_user_id
  LIMIT 1;

  RETURN json_build_object(
    'my_gift_status', COALESCE(my_gift_status, 'not_started'),
    'gift_for_me_status', COALESCE(gift_for_me_status, 'not_started'),
    'my_gift_bought', COALESCE(my_gift_status, 'not_started') = 'purchased',
    'gift_for_me_bought', COALESCE(gift_for_me_status, 'not_started') = 'purchased'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_gift_status() TO authenticated;
-- Participant-only. Saves progress for the authenticated user's gift.
CREATE OR REPLACE FUNCTION public.set_gift_status(p_status TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('not_started', 'shopee', 'buying', 'purchased') THEN
    RAISE EXCEPTION 'Invalid gift status';
  END IF;

  UPDATE public.assignments
  SET gift_status = p_status,
      gift_bought = (p_status = 'purchased')
  WHERE giver_id = current_user_id AND locked = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lock your draw before updating gift status';
  END IF;

  RETURN json_build_object('success', TRUE, 'gift_status', p_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_gift_status(TEXT) TO authenticated;

-- -------------------------------------------------------------------
-- Function: cancel_gift_bought()
-- Participant-only. Clears the signed-in user's own purchased flag.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_gift_bought()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  UPDATE public.assignments
  SET gift_bought = FALSE, gift_status = 'not_started'
  WHERE giver_id = current_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No draw assignment found for you';
  END IF;

  RETURN json_build_object(
    'success', TRUE,
    'gift_bought', FALSE,
    'message', 'Gift purchase status cancelled'
  );
END;
$$;

-- -------------------------------------------------------------------
-- Function: mark_gift_bought()
-- Participant-only. Marks the authenticated user's own gift as purchased.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_gift_bought()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  UPDATE public.assignments
  SET gift_bought = TRUE, gift_status = 'purchased'
  WHERE giver_id = current_user_id AND locked = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No draw assignment found for you';
  END IF;

  RETURN json_build_object(
    'success', TRUE,
    'gift_bought', TRUE,
    'message', 'Gift marked as purchased'
  );
END;
$$;

-- -------------------------------------------------------------------
-- Function: reset_user_draw(target_user_id)
-- Organizer-only. Unlocks a participant's existing assignment so they
-- can view it again. The assigned recipient does not change.
-- -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reset_user_draw(target_user_id UUID)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND locked = TRUE) THEN
    RAISE EXCEPTION 'The organizer has locked the draw';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = current_user_id
      AND (
        COALESCE(p.is_organizer, FALSE)
        OR LOWER(p.email) = 'lp.vallejo19@gmail.com'
        OR p.id = (
          SELECT first_profile.id
          FROM public.profiles first_profile
          ORDER BY first_profile.created_at ASC
          LIMIT 1
        )
      )
  ) THEN
    RAISE EXCEPTION 'Only the organizer can reset a participant draw';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = TRUE) THEN
    RAISE EXCEPTION 'The draw has not started yet';
  END IF;

  UPDATE public.assignments
  SET locked = FALSE
  WHERE giver_id = target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No draw assignment found for this participant';
  END IF;

  RETURN json_build_object(
    'success', TRUE,
    'message', 'Draw access reset. The existing assignment is unchanged.',
    'participant_id', target_user_id
  );
END;
$$;
GRANT EXECUTE ON FUNCTION public.reset_user_draw(UUID) TO authenticated;

-- -------------------------------------------------------------------
-- Function: reset_wishes_for_user()
-- Organizer-only. Resets a target user's wishes and logs the reset.
-- lp.vallejo19@gmail.com may explicitly confirm even if a gift is marked purchased.
-- -------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.reset_wishes_for_user(UUID, BOOLEAN);
CREATE OR REPLACE FUNCTION public.reset_wishes_for_user(
  target_user_id UUID,
  confirm_draw_started BOOLEAN DEFAULT FALSE,
  confirm_gift_bought BOOLEAN DEFAULT FALSE
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  is_org BOOLEAN := FALSE;
  draw_started BOOLEAN := FALSE;
  gift_already_bought BOOLEAN := FALSE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = current_user_id
      AND (
        LOWER(BTRIM(p.email)) = 'lp.vallejo19@gmail.com'
        OR LOWER(BTRIM(auth.jwt()->>'email')) = 'lp.vallejo19@gmail.com'
      )
  ) INTO is_org;

  IF NOT is_org THEN RAISE EXCEPTION 'Only organizers can reset wishes'; END IF;

  IF confirm_gift_bought AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = current_user_id
      AND (
        LOWER(BTRIM(p.email)) = 'lp.vallejo19@gmail.com'
        OR LOWER(BTRIM(auth.jwt()->>'email')) = 'lp.vallejo19@gmail.com'
      )
  ) THEN
    RAISE EXCEPTION 'Only lp.vallejo19@gmail.com can confirm a reset after a gift is marked purchased';
  END IF;

  SELECT started INTO draw_started FROM public.draw_state WHERE id = 1;
  IF draw_started AND NOT confirm_draw_started THEN
    RAISE EXCEPTION 'The draw has already started. Confirm again to reset.';
  END IF;

  SELECT COALESCE(a.gift_bought, FALSE) INTO gift_already_bought
  FROM public.assignments a
  WHERE a.receiver_id = target_user_id
  LIMIT 1;

  IF gift_already_bought AND NOT confirm_gift_bought THEN
    RAISE EXCEPTION 'GIFT_PURCHASE_CONFIRMATION_REQUIRED: A gift has already been marked purchased for this person';
  END IF;

  UPDATE public.assignments
  SET gift_bought = FALSE, gift_status = 'not_started'
  WHERE receiver_id = target_user_id;

    DELETE FROM public.wishes WHERE user_id = target_user_id;
  INSERT INTO public.wish_resets (reset_by, reset_for)
  VALUES (current_user_id, target_user_id);

  RETURN json_build_object(
    'success', TRUE,
    'message', 'Wishes reset successfully',
    'reset_for', target_user_id,
    'gift_already_bought', COALESCE(gift_already_bought, FALSE)
  );
END;
$$;
-- -------------------------------------------------------------------
-- Function: set_draw_global_lock(p_locked)
-- Organizer-only global pause. Existing assignments are left unchanged.
ALTER TABLE public.draw_state ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.set_draw_global_lock(p_locked BOOLEAN)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to change draw access';
  END IF;

  IF p_locked IS NULL THEN
    RAISE EXCEPTION 'A lock state is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = current_user_id
      AND (
        COALESCE(p.is_organizer, FALSE)
        OR LOWER(p.email) = 'lp.vallejo19@gmail.com'
        OR p.id = (
          SELECT first_profile.id
          FROM public.profiles first_profile
          ORDER BY first_profile.created_at ASC
          LIMIT 1
        )
      )
  ) THEN
    RAISE EXCEPTION 'Only an organizer can lock or unlock the draw';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = TRUE) THEN
    RAISE EXCEPTION 'The draw has not started yet';
  END IF;

  UPDATE public.draw_state
  SET locked = p_locked
  WHERE id = 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draw state is unavailable';
  END IF;

  RETURN json_build_object(
    'locked', p_locked,
    'message', CASE WHEN p_locked THEN 'Draw locked for everyone' ELSE 'Draw unlocked for everyone' END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_draw_global_lock(BOOLEAN) TO authenticated;
-- Grant execute on functions to authenticated users
-- -------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.start_draw() TO authenticated;
GRANT EXECUTE ON FUNCTION public.draw_my_person() TO authenticated;
GRANT EXECUTE ON FUNCTION public.lock_draw() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_gift_bought() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_gift_bought() TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_wishes_for_user(UUID, BOOLEAN, BOOLEAN) TO authenticated;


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
-- Refresh PostgREST so the updated three-argument reset RPC is available.
NOTIFY pgrst, 'reload schema';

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

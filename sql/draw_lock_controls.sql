ALTER TABLE public.draw_state ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE;
INSERT INTO public.draw_state (id, started, started_at, locked)
VALUES (1, FALSE, NULL, FALSE)
ON CONFLICT (id) DO NOTHING;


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


-- Reject participant draw actions while the organizer has paused access.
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

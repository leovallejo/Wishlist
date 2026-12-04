-- Allow all participants to manage their own wishes until the draw begins.
DROP POLICY IF EXISTS "Users can insert their own wishes" ON public.wishes;
DROP POLICY IF EXISTS "Users can insert their own wishes before draw" ON public.wishes;
CREATE POLICY "Users can insert their own wishes before draw"
  ON public.wishes FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );

DROP POLICY IF EXISTS "Users can update their own wishes before draw" ON public.wishes;
CREATE POLICY "Users can update their own wishes before draw"
  ON public.wishes FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );

DROP POLICY IF EXISTS "Users can delete their own wishes" ON public.wishes;
DROP POLICY IF EXISTS "Users can delete their own wishes before draw" ON public.wishes;
CREATE POLICY "Users can delete their own wishes before draw"
  ON public.wishes FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.draw_state WHERE id = 1 AND started = FALSE)
  );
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

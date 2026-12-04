-- Allow Auth user deletion to remove related Gift Exchange records.
-- Run in the Supabase SQL Editor as the project database owner.
BEGIN;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_id_fkey;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_id_fkey
  FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.wishes
  DROP CONSTRAINT IF EXISTS wishes_user_id_fkey;
ALTER TABLE public.wishes
  ADD CONSTRAINT wishes_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.assignments
  DROP CONSTRAINT IF EXISTS assignments_giver_id_fkey;
ALTER TABLE public.assignments
  ADD CONSTRAINT assignments_giver_id_fkey
  FOREIGN KEY (giver_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.assignments
  DROP CONSTRAINT IF EXISTS assignments_receiver_id_fkey;
ALTER TABLE public.assignments
  ADD CONSTRAINT assignments_receiver_id_fkey
  FOREIGN KEY (receiver_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.wish_resets
  DROP CONSTRAINT IF EXISTS wish_resets_reset_by_fkey;
ALTER TABLE public.wish_resets
  ADD CONSTRAINT wish_resets_reset_by_fkey
  FOREIGN KEY (reset_by) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.wish_resets
  DROP CONSTRAINT IF EXISTS wish_resets_reset_for_fkey;
ALTER TABLE public.wish_resets
  ADD CONSTRAINT wish_resets_reset_for_fkey
  FOREIGN KEY (reset_for) REFERENCES public.profiles(id) ON DELETE CASCADE;

COMMIT;

-- Gift Exchange 2026 - Supabase Schema
-- Run this in the Supabase SQL Editor
-- Safe to re-run: uses IF NOT EXISTS throughout

-- 1. Profiles table (extends auth.users)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  is_organizer BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Wishes table - one submission per user (unique constraint on user_id)
CREATE TABLE IF NOT EXISTS wishes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL UNIQUE,
  wish1 TEXT NOT NULL,
  wish2 TEXT NOT NULL,
  wish3 TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Draw state - single row tracking whether the draw has started
CREATE TABLE IF NOT EXISTS draw_state (
  id INTEGER PRIMARY KEY DEFAULT 1,
  started BOOLEAN DEFAULT FALSE,
  started_at TIMESTAMPTZ
);

ALTER TABLE public.draw_state ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE;

-- 4. Assignments - giver -> receiver pairing (derangement)
CREATE TABLE IF NOT EXISTS assignments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  giver_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL UNIQUE,
  receiver_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL UNIQUE,
  locked BOOLEAN DEFAULT FALSE,
  gift_bought BOOLEAN DEFAULT FALSE,
  gift_status TEXT NOT NULL DEFAULT 'not_started',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Wish resets audit log
CREATE TABLE IF NOT EXISTS wish_resets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  reset_by UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  reset_for UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add is_organizer column if it doesn't exist (for existing databases)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'is_organizer'
  ) THEN
    ALTER TABLE profiles ADD COLUMN is_organizer BOOLEAN DEFAULT FALSE;
  END IF;
END $$;

-- Add gift_bought column if it doesn't exist (for existing databases)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'assignments' AND column_name = 'gift_bought'
  ) THEN
    ALTER TABLE assignments ADD COLUMN gift_bought BOOLEAN DEFAULT FALSE;
  END IF;
END $$;

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS gift_status TEXT NOT NULL DEFAULT 'not_started';

-- Ensure draw_state has exactly one row
INSERT INTO draw_state (id, started, started_at)
VALUES (1, FALSE, NULL)
ON CONFLICT (id) DO NOTHING;

-- Auto-create profile row when a new user signs up via Supabase Auth
-- Migration: create profiles for existing auth.users who don't have one yet
INSERT INTO profiles (id, display_name, email)
SELECT 
  au.id,
  COALESCE(au.raw_user_meta_data->>'display_name', au.email),
  au.email
FROM auth.users au
LEFT JOIN profiles p ON p.id = au.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

-- Designate the requested admin account as an organizer.
UPDATE profiles
SET is_organizer = TRUE
WHERE LOWER(email) = 'lp.vallejo19@gmail.com';

-- Auto-create profile trigger function
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, email, is_organizer)
  VALUES (
    new.id,
    COALESCE(new.raw_user_meta_data->>'display_name', new.email),
    new.email,
    LOWER(new.email) = 'lp.vallejo19@gmail.com'
  );
  RETURN new;
END;
$$;
-- Drop and recreate trigger to be idempotent
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wishes_user_id ON wishes(user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_giver_id ON assignments(giver_id);
CREATE INDEX IF NOT EXISTS idx_assignments_receiver_id ON assignments(receiver_id);
CREATE INDEX IF NOT EXISTS idx_wish_resets_reset_by ON wish_resets(reset_by);
CREATE INDEX IF NOT EXISTS idx_wish_resets_reset_for ON wish_resets(reset_for);




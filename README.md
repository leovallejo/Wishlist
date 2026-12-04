# Gift Exchange 2026

A mobile-first Secret Santa gift exchange web app built with React, Tailwind CSS, and Supabase. Deployed on Vercel.

## Features

- **Auth:** Email + password sign up and sign in via Supabase Auth
- **Organizer:** The first account, designated admin, and profiles marked with is_organizer = TRUE.
- **Join:** Participants submit 3 wishes (one-time submission, locked after)
- **Participants:** View who joined, wishes hidden until draw
- **Draw:** Organizer starts a server-generated derangement (nobody gets themselves). Participants draw their person and lock it.
- **Security:** Row Level Security (RLS) on all tables. Draw logic in Supabase RPC functions (server-side, bypass-proof).

## Tech Stack

- React 18 + Vite
- Tailwind CSS
- Supabase (Auth + PostgreSQL + RLS + RPC)
- Vercel (hosting)

## Setup

### 1. Install Node.js

Download and install Node.js LTS from [nodejs.org](https://nodejs.org/).

### 2. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Note your **Project URL** and **anon public key** from Project Settings → API.
3. In the Supabase SQL Editor, run these files in order:
   - `sql/schema.sql` — creates tables
   - `sql/functions.sql` — creates RPC functions (`start_draw`, `draw_my_person`, `lock_draw`)
   - `sql/rls.sql` — enables Row Level Security policies

### 3. Configure Environment Variables

Copy `client/.env.example` to `client/.env.local` and fill in:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Organizer access is assigned in the database. The designated admin account is lp.vallejo19@gmail.com; additional organizers should be marked is_organizer = TRUE by a database administrator. The first account remains a fallback organizer.

### 4. Run Locally

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173

### 5. Deploy to Vercel

1. Push this project to a GitHub repository.
2. In Vercel, import the repository.
3. Set the build settings:
   - **Framework preset:** Vite
   - **Build command:** `cd client && npm run build`
   - **Output directory:** `client/dist`
   - **Root directory:** `./` (or configure `vercel.json`)
4. Add environment variables in Vercel project settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Deploy.

## Database Schema

| Table | Purpose |
|-------|---------|
| `profiles` | User display name and email |
| `wishes` | 3 wishes per user (unique on user_id) |
| `draw_state` | Whether the draw has started |
| `assignments` | Giver → receiver pairing (unique on both) |

## RLS Policies

- **profiles:** All authenticated users can read; users can insert/update their own profile
- **wishes:** Users can read their own wishes; assigned giver can read receiver's wishes; users insert their own
- **draw_state:** All authenticated users can read
- **assignments:** Users can read their own assignment (as giver)

## RPC Functions

| Function | Purpose |
|----------|---------|
| `start_draw()` | Organizer generates derangement, starts draw |
| `draw_my_person()` | Reveals a user's assignment without locking |
| `lock_draw()` | Locks a user's assignment permanently |

## License

MIT



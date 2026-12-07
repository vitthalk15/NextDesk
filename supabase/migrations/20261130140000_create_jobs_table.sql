-- Migration: create_jobs_table
-- Creates the public.jobs table for cached Brave Search job matches per user,
-- with strict RLS policies, performance indexes, and idempotent upsert support.

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('greenhouse', 'lever', 'workable', 'wellfound')),
  title text not null,
  company text not null,
  company_logo text,
  location text,
  salary text,
  job_type text,
  experience_level text,
  description text,
  tags jsonb not null default '[]'::jsonb,
  match_score integer not null default 0 check (match_score >= 0 and match_score <= 100),
  job_url text not null,
  source_url text,
  applied_status text not null default 'not_applied' check (
    applied_status in ('not_applied', 'applied', 'interviewing', 'offered', 'rejected')
  ),
  saved_status boolean not null default false,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Unique index per user + job URL to prevent duplicate job entries on cache refresh
create unique index if not exists jobs_user_job_url_uidx
  on public.jobs (user_id, job_url);

-- Composite indexes for 6-hour platform cache checks and match score sorting
create index if not exists jobs_user_platform_fetched_idx
  on public.jobs (user_id, platform, fetched_at desc);

create index if not exists jobs_user_match_score_idx
  on public.jobs (user_id, match_score desc, fetched_at desc);

create index if not exists jobs_user_saved_idx
  on public.jobs (user_id, saved_status)
  where saved_status = true;

-- Enable Row Level Security and grant authenticated access
alter table public.jobs enable row level security;
grant select, insert, update, delete on public.jobs to authenticated;

create policy "Users can view own jobs"
  on public.jobs for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own jobs"
  on public.jobs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own jobs"
  on public.jobs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own jobs"
  on public.jobs for delete
  to authenticated
  using ((select auth.uid()) = user_id);

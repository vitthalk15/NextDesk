-- Migration: create_job_platform_caches
-- Tracks per-user, per-platform Brave Search fetch timestamps and profile snapshot
-- so empty results are cached for 6 hours, failed fetches never overwrite cache freshness,
-- and profile updates invalidate stale match scores.

create table if not exists public.job_platform_caches (
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('greenhouse', 'lever', 'workable', 'wellfound')),
  last_fetched_at timestamptz not null default now(),
  profile_updated_at text not null default '',
  result_count integer not null default 0 check (result_count >= 0),
  primary key (user_id, platform)
);

create index if not exists job_platform_caches_user_fetched_idx
  on public.job_platform_caches (user_id, last_fetched_at desc);

alter table public.job_platform_caches enable row level security;
grant select, insert, update, delete on public.job_platform_caches to authenticated;

create policy "Users can view own job platform caches"
  on public.job_platform_caches for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own job platform caches"
  on public.job_platform_caches for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own job platform caches"
  on public.job_platform_caches for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own job platform caches"
  on public.job_platform_caches for delete
  to authenticated
  using ((select auth.uid()) = user_id);

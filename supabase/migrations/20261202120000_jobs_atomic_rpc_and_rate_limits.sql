-- Migration: jobs_atomic_rpc_and_rate_limits
-- 1. Adds atomic DB-backed per-user and global Brave Search API rate-limit tracking
--    so concurrent requests and serverless cold starts cannot bypass shared API quotas.
-- 2. Adds atomic upsert_discovered_jobs RPC that updates only job-discovery fields
--    (preserving concurrent saved_status and applied_status updates), prunes stale
--    untracked jobs, and updates job_platform_caches in a single transaction.

create table if not exists public.brave_api_usage_windows (
  scope_key text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.brave_api_usage_windows enable row level security;
revoke all on public.brave_api_usage_windows from anon, authenticated;

create or replace function public.consume_brave_search_budget(
  p_user_limit integer default 8,
  p_global_limit integer default 120,
  p_window_seconds integer default 3600
)
returns table (
  allowed boolean,
  limit_scope text,
  retry_after_seconds integer,
  user_remaining integer,
  global_remaining integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_now timestamptz := now();
  v_window interval := make_interval(secs => greatest(coalesce(p_window_seconds, 3600), 60));
  v_user_limit integer := greatest(coalesce(p_user_limit, 8), 1);
  v_global_limit integer := greatest(coalesce(p_global_limit, 120), 1);
  v_user_scope text;
  v_user_row public.brave_api_usage_windows%rowtype;
  v_global_row public.brave_api_usage_windows%rowtype;
  v_user_count integer := 0;
  v_global_count integer := 0;
  v_user_window_start timestamptz := v_now;
  v_global_window_start timestamptz := v_now;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  v_user_scope := 'user:' || v_user_id::text;

  -- Serialize budget checks across concurrent requests/instances
  perform pg_advisory_xact_lock(hashtext('brave_budget_global'));

  select *
  into v_user_row
  from public.brave_api_usage_windows w
  where w.scope_key = v_user_scope
  for update;

  if found and (v_user_row.window_started_at + v_window) > v_now then
    v_user_count := v_user_row.request_count;
    v_user_window_start := v_user_row.window_started_at;
  end if;

  if v_user_count >= v_user_limit then
    return query
    select
      false,
      'user'::text,
      greatest(1, ceil(extract(epoch from ((v_user_window_start + v_window) - v_now)))::integer),
      0,
      greatest(0, v_global_limit - v_global_count);
    return;
  end if;

  select *
  into v_global_row
  from public.brave_api_usage_windows w
  where w.scope_key = 'global'
  for update;

  if found and (v_global_row.window_started_at + v_window) > v_now then
    v_global_count := v_global_row.request_count;
    v_global_window_start := v_global_row.window_started_at;
  end if;

  if v_global_count >= v_global_limit then
    return query
    select
      false,
      'global'::text,
      greatest(1, ceil(extract(epoch from ((v_global_window_start + v_window) - v_now)))::integer),
      greatest(0, v_user_limit - v_user_count),
      0;
    return;
  end if;

  insert into public.brave_api_usage_windows (scope_key, window_started_at, request_count, updated_at)
  values (v_user_scope, v_user_window_start, v_user_count + 1, v_now)
  on conflict (scope_key) do update
  set
    window_started_at = excluded.window_started_at,
    request_count = excluded.request_count,
    updated_at = excluded.updated_at;

  insert into public.brave_api_usage_windows (scope_key, window_started_at, request_count, updated_at)
  values ('global', v_global_window_start, v_global_count + 1, v_now)
  on conflict (scope_key) do update
  set
    window_started_at = excluded.window_started_at,
    request_count = excluded.request_count,
    updated_at = excluded.updated_at;

  return query
  select
    true,
    null::text,
    0,
    greatest(0, v_user_limit - (v_user_count + 1)),
    greatest(0, v_global_limit - (v_global_count + 1));
end;
$$;

revoke all on function public.consume_brave_search_budget(integer, integer, integer) from public;
grant execute on function public.consume_brave_search_budget(integer, integer, integer) to authenticated;

create or replace function public.upsert_discovered_jobs(
  p_jobs jsonb,
  p_refreshed_platforms text[],
  p_fetched_at timestamptz,
  p_profile_updated_at text default ''
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_fetched_at timestamptz := coalesce(p_fetched_at, now());
  v_valid_platforms text[];
  v_upserted_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('jobs_refresh'));

  select coalesce(array_agg(distinct p), array[]::text[])
  into v_valid_platforms
  from unnest(coalesce(p_refreshed_platforms, array[]::text[])) as p
  where p in ('greenhouse', 'lever', 'workable', 'wellfound');

  if jsonb_typeof(coalesce(p_jobs, '[]'::jsonb)) = 'array'
     and jsonb_array_length(coalesce(p_jobs, '[]'::jsonb)) > 0 then
    with upserted as (
      insert into public.jobs (
        user_id,
        platform,
        title,
        company,
        company_logo,
        location,
        salary,
        job_type,
        experience_level,
        description,
        tags,
        match_score,
        job_url,
        source_url,
        applied_status,
        saved_status,
        fetched_at
      )
      select
        v_user_id,
        item.platform,
        item.title,
        item.company,
        item.company_logo,
        item.location,
        item.salary,
        item.job_type,
        item.experience_level,
        item.description,
        coalesce(item.tags, '[]'::jsonb),
        greatest(0, least(100, coalesce(item.match_score, 0))),
        item.job_url,
        item.source_url,
        'not_applied',
        false,
        v_fetched_at
      from jsonb_to_recordset(p_jobs) as item(
        platform text,
        title text,
        company text,
        company_logo text,
        location text,
        salary text,
        job_type text,
        experience_level text,
        description text,
        tags jsonb,
        match_score integer,
        job_url text,
        source_url text
      )
      where item.platform in ('greenhouse', 'lever', 'workable', 'wellfound')
        and item.job_url is not null
        and length(trim(item.job_url)) > 0
      on conflict (user_id, job_url) do update
      set
        platform = excluded.platform,
        title = excluded.title,
        company = excluded.company,
        company_logo = excluded.company_logo,
        location = excluded.location,
        salary = excluded.salary,
        job_type = excluded.job_type,
        experience_level = excluded.experience_level,
        description = excluded.description,
        tags = excluded.tags,
        match_score = excluded.match_score,
        source_url = excluded.source_url,
        fetched_at = excluded.fetched_at
      returning id
    )
    select count(*) into v_upserted_count from upserted;
  end if;

  if coalesce(array_length(v_valid_platforms, 1), 0) > 0 then
    -- Preserve saved and applied jobs; only prune stale untracked listings
    delete from public.jobs
    where user_id = v_user_id
      and platform = any(v_valid_platforms)
      and saved_status = false
      and applied_status = 'not_applied'
      and fetched_at < v_fetched_at;

    insert into public.job_platform_caches (
      user_id,
      platform,
      last_fetched_at,
      profile_updated_at,
      result_count
    )
    select
      v_user_id,
      p.platform_name,
      v_fetched_at,
      coalesce(p_profile_updated_at, ''),
      coalesce((
        select count(*)::integer
        from jsonb_to_recordset(coalesce(p_jobs, '[]'::jsonb)) as item(platform text)
        where item.platform = p.platform_name
      ), 0)
    from unnest(v_valid_platforms) as p(platform_name)
    on conflict (user_id, platform) do update
    set
      last_fetched_at = excluded.last_fetched_at,
      profile_updated_at = excluded.profile_updated_at,
      result_count = excluded.result_count;
  end if;

  return v_upserted_count;
end;
$$;

revoke all on function public.upsert_discovered_jobs(jsonb, text[], timestamptz, text) from public;
grant execute on function public.upsert_discovered_jobs(jsonb, text[], timestamptz, text) to authenticated;

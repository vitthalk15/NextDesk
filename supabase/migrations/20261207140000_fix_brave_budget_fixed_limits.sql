-- Forward fix: consume_brave_search_budget must not accept caller-controlled limits.
-- The previous signature (integer, integer, integer) is dropped so authenticated
-- users cannot raise per-user or global quotas. Limits are fixed inside the function.
-- This file is additive. It does not edit migrations that may already be applied.

drop function if exists public.consume_brave_search_budget(integer, integer, integer);

create or replace function public.consume_brave_search_budget()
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
  v_window interval := make_interval(secs => 3600);
  v_user_limit constant integer := 8;
  v_global_limit constant integer := 120;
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

  -- Serialize budget checks so parallel requests cannot overspend the shared window.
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

revoke all on function public.consume_brave_search_budget() from public;
revoke all on function public.consume_brave_search_budget() from anon;
revoke all on function public.consume_brave_search_budget() from authenticated;
grant execute on function public.consume_brave_search_budget() to authenticated;

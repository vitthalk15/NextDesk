-- Migration: resume_atomic_rpcs_and_lifecycle
-- Adds parse attempt leases, recoverable deletion state, atomic RPCs for
-- resume import, per-section profile collection replacement, primary selection,
-- and recoverable deletion.

-- 1. Add parse lease and recoverable deletion columns to public.resumes
alter table public.resumes
  add column if not exists parse_attempt_token uuid,
  add column if not exists parse_lease_expires_at timestamptz,
  add column if not exists parse_profile_baseline_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists resumes_user_active_created_idx
  on public.resumes (user_id, created_at desc)
  where deleted_at is null;

-- 2. Claim a resume parse attempt atomically with lease protection
create or replace function public.claim_resume_parse_attempt(
  p_resume_id uuid,
  p_attempt_token uuid,
  p_lease_seconds integer default 120
)
returns table (
  id uuid,
  file_name text,
  storage_path text,
  mime_type text,
  raw_text text
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_resume public.resumes%rowtype;
  v_active_other_count integer;
  v_baseline_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_attempt_token is null then
    raise exception 'INVALID_ATTEMPT_TOKEN';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resume_parse_claim'));

  select *
  into v_resume
  from public.resumes r
  where r.id = p_resume_id
    and r.user_id = v_user_id
    and r.deleted_at is null
  for update;

  if not found then
    raise exception 'RESUME_NOT_FOUND';
  end if;

  if v_resume.parse_status = 'parsed' then
    raise exception 'RESUME_ALREADY_PARSED';
  end if;

  if v_resume.parse_status = 'pending'
     and v_resume.parse_attempt_token is not null
     and v_resume.parse_lease_expires_at is not null
     and v_resume.parse_lease_expires_at >= now() then
    raise exception 'PARSE_ALREADY_IN_PROGRESS';
  end if;

  -- Prevent a user from running multiple concurrent active parses across resumes
  select count(*)
  into v_active_other_count
  from public.resumes r
  where r.user_id = v_user_id
    and r.id <> p_resume_id
    and r.deleted_at is null
    and r.parse_status = 'pending'
    and r.parse_attempt_token is not null
    and r.parse_lease_expires_at is not null
    and r.parse_lease_expires_at >= now();

  if v_active_other_count > 0 then
    raise exception 'USER_PARSE_LIMIT_REACHED';
  end if;

  select p.updated_at
  into v_baseline_updated_at
  from public.profiles p
  where p.id = v_user_id;

  update public.resumes r
  set
    parse_status = 'pending',
    parse_attempt_token = p_attempt_token,
    parse_lease_expires_at = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 30)),
    parse_profile_baseline_at = v_baseline_updated_at,
    parse_error = null
  where r.id = p_resume_id
    and r.user_id = v_user_id;

  return query
  select
    v_resume.id,
    v_resume.file_name,
    v_resume.storage_path,
    v_resume.mime_type,
    v_resume.raw_text;
end;
$$;

-- 3. Save extracted raw text only if the caller holds the active attempt token
create or replace function public.save_resume_extracted_text(
  p_resume_id uuid,
  p_attempt_token uuid,
  p_raw_text text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  update public.resumes r
  set raw_text = p_raw_text
  where r.id = p_resume_id
    and r.user_id = v_user_id
    and r.deleted_at is null
    and r.parse_attempt_token = p_attempt_token
    and r.parse_status = 'pending'
    and r.parse_lease_expires_at is not null
    and r.parse_lease_expires_at >= now();

  return found;
end;
$$;

-- 4. Mark a parse attempt failed only if the caller still holds the active attempt token
create or replace function public.fail_resume_parse_attempt(
  p_resume_id uuid,
  p_attempt_token uuid,
  p_error text
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  update public.resumes r
  set
    parse_status = 'failed',
    parse_error = p_error,
    parse_lease_expires_at = null
  where r.id = p_resume_id
    and r.user_id = v_user_id
    and r.deleted_at is null
    and r.parse_attempt_token = p_attempt_token
    and r.parse_status = 'pending';

  return found;
end;
$$;

-- 5. Atomic transactional resume import (child collections + profile + resume finalization)
create or replace function public.save_parsed_resume_import(
  p_resume_id uuid,
  p_attempt_token uuid,
  p_raw_text text,
  p_parsed_data jsonb,
  p_profile jsonb,
  p_skills jsonb,
  p_work_experiences jsonb,
  p_educations jsonb,
  p_projects jsonb,
  p_certifications jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_resume public.resumes%rowtype;
  v_existing_name text;
  v_existing_email text;
  v_existing_onboarded_at timestamptz;
  v_existing_updated_at timestamptz;
  v_parsed_name text;
  v_parsed_email text;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_profile is null or jsonb_typeof(p_profile) <> 'object' then
    raise exception 'INVALID_IMPORT_PAYLOAD';
  end if;

  if p_skills is null or jsonb_typeof(p_skills) <> 'array'
     or p_work_experiences is null or jsonb_typeof(p_work_experiences) <> 'array'
     or p_educations is null or jsonb_typeof(p_educations) <> 'array'
     or p_projects is null or jsonb_typeof(p_projects) <> 'array'
     or p_certifications is null or jsonb_typeof(p_certifications) <> 'array' then
    raise exception 'INVALID_IMPORT_PAYLOAD';
  end if;

  -- Serialize all resume imports and profile collection writes for this user
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resume_import'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('skills'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('work_experiences'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('educations'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('projects'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('certifications'));
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resumes_primary'));

  select *
  into v_resume
  from public.resumes r
  where r.id = p_resume_id
    and r.user_id = v_user_id
    and r.deleted_at is null
  for update;

  if not found then
    raise exception 'RESUME_NOT_FOUND';
  end if;

  if v_resume.parse_attempt_token is distinct from p_attempt_token
     or v_resume.parse_status <> 'pending'
     or v_resume.parse_lease_expires_at is null
     or v_resume.parse_lease_expires_at < now() then
    raise exception 'STALE_PARSE_ATTEMPT';
  end if;

  select p.full_name, p.email, p.onboarding_completed_at, p.updated_at
  into v_existing_name, v_existing_email, v_existing_onboarded_at, v_existing_updated_at
  from public.profiles p
  where p.id = v_user_id
  for update;

  if found
     and v_existing_onboarded_at is not null
     and v_resume.parse_profile_baseline_at is not null
     and v_existing_updated_at is distinct from v_resume.parse_profile_baseline_at then
    raise exception 'PROFILE_MODIFIED_CONCURRENTLY';
  end if;

  -- Replace non-empty child collections atomically; preserve existing data when parser returns []
  if jsonb_array_length(p_skills) > 0 then
    delete from public.skills where user_id = v_user_id;
    insert into public.skills (user_id, name, category, sort_order)
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'category', '')), ''),
      coalesce((item->>'sort_order')::integer, ord::integer - 1)
    from jsonb_array_elements(p_skills) with ordinality as t(item, ord);
  end if;

  if jsonb_array_length(p_work_experiences) > 0 then
    delete from public.work_experiences where user_id = v_user_id;
    insert into public.work_experiences (
      user_id, company, title, start_date, end_date, is_current, responsibilities, sort_order
    )
    select
      v_user_id,
      trim(item->>'company'),
      trim(item->>'title'),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      case
        when coalesce((item->>'is_current')::boolean, false) then null
        else nullif(trim(coalesce(item->>'end_date', '')), '')
      end,
      coalesce((item->>'is_current')::boolean, false),
      coalesce(
        array(
          select trim(val)
          from jsonb_array_elements_text(coalesce(item->'responsibilities', '[]'::jsonb)) as val
          where trim(val) <> ''
        ),
        '{}'::text[]
      ),
      coalesce((item->>'sort_order')::integer, ord::integer - 1)
    from jsonb_array_elements(p_work_experiences) with ordinality as t(item, ord);
  end if;

  if jsonb_array_length(p_educations) > 0 then
    delete from public.educations where user_id = v_user_id;
    insert into public.educations (
      user_id, institution, degree, field_of_study, start_date, end_date, description, sort_order
    )
    select
      v_user_id,
      trim(item->>'institution'),
      nullif(trim(coalesce(item->>'degree', '')), ''),
      nullif(trim(coalesce(item->>'field_of_study', '')), ''),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      nullif(trim(coalesce(item->>'end_date', '')), ''),
      nullif(trim(coalesce(item->>'description', '')), ''),
      coalesce((item->>'sort_order')::integer, ord::integer - 1)
    from jsonb_array_elements(p_educations) with ordinality as t(item, ord);
  end if;

  if jsonb_array_length(p_projects) > 0 then
    delete from public.projects where user_id = v_user_id;
    insert into public.projects (
      user_id, name, description, url, start_date, end_date, technologies, sort_order
    )
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'description', '')), ''),
      nullif(trim(coalesce(item->>'url', '')), ''),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      nullif(trim(coalesce(item->>'end_date', '')), ''),
      coalesce(
        array(
          select trim(val)
          from jsonb_array_elements_text(coalesce(item->'technologies', '[]'::jsonb)) as val
          where trim(val) <> ''
        ),
        '{}'::text[]
      ),
      coalesce((item->>'sort_order')::integer, ord::integer - 1)
    from jsonb_array_elements(p_projects) with ordinality as t(item, ord);
  end if;

  if jsonb_array_length(p_certifications) > 0 then
    delete from public.certifications where user_id = v_user_id;
    insert into public.certifications (
      user_id, name, issuer, issue_date, expiry_date, credential_url, sort_order
    )
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'issuer', '')), ''),
      nullif(trim(coalesce(item->>'issue_date', '')), ''),
      nullif(trim(coalesce(item->>'expiry_date', '')), ''),
      nullif(trim(coalesce(item->>'credential_url', '')), ''),
      coalesce((item->>'sort_order')::integer, ord::integer - 1)
    from jsonb_array_elements(p_certifications) with ordinality as t(item, ord);
  end if;

  -- Upsert profile fields & onboarding completion
  v_parsed_name := nullif(trim(coalesce(p_profile->>'full_name', '')), '');
  v_parsed_email := nullif(trim(coalesce(p_profile->>'email', '')), '');

  insert into public.profiles (
    id,
    full_name,
    email,
    phone,
    location,
    headline,
    professional_summary,
    linkedin_url,
    github_url,
    website_url,
    additional_links,
    active_resume_id,
    onboarding_completed,
    onboarding_completed_at
  )
  values (
    v_user_id,
    coalesce(v_parsed_name, v_existing_name),
    coalesce(v_existing_email, v_parsed_email),
    nullif(trim(coalesce(p_profile->>'phone', '')), ''),
    nullif(trim(coalesce(p_profile->>'location', '')), ''),
    nullif(trim(coalesce(p_profile->>'headline', '')), ''),
    nullif(trim(coalesce(p_profile->>'professional_summary', '')), ''),
    nullif(trim(coalesce(p_profile->>'linkedin_url', '')), ''),
    nullif(trim(coalesce(p_profile->>'github_url', '')), ''),
    nullif(trim(coalesce(p_profile->>'website_url', '')), ''),
    case
      when p_profile->'additional_links' is not null
           and jsonb_typeof(p_profile->'additional_links') = 'array' then
        p_profile->'additional_links'
      else '[]'::jsonb
    end,
    p_resume_id,
    true,
    coalesce(v_existing_onboarded_at, now())
  )
  on conflict (id) do update set
    full_name = coalesce(v_parsed_name, public.profiles.full_name),
    email = coalesce(public.profiles.email, v_parsed_email),
    phone = coalesce(excluded.phone, public.profiles.phone),
    location = coalesce(excluded.location, public.profiles.location),
    headline = coalesce(excluded.headline, public.profiles.headline),
    professional_summary = coalesce(excluded.professional_summary, public.profiles.professional_summary),
    linkedin_url = coalesce(excluded.linkedin_url, public.profiles.linkedin_url),
    github_url = coalesce(excluded.github_url, public.profiles.github_url),
    website_url = coalesce(excluded.website_url, public.profiles.website_url),
    additional_links = case
      when jsonb_array_length(excluded.additional_links) > 0 then excluded.additional_links
      else public.profiles.additional_links
    end,
    active_resume_id = excluded.active_resume_id,
    onboarding_completed = true,
    onboarding_completed_at = coalesce(public.profiles.onboarding_completed_at, now());

  -- Finalize primary flags & resume parse status atomically
  update public.resumes
  set is_primary = false
  where user_id = v_user_id
    and id <> p_resume_id
    and deleted_at is null
    and is_primary = true;

  update public.resumes
  set
    raw_text = p_raw_text,
    parsed_data = coalesce(p_parsed_data, '{}'::jsonb),
    parse_status = 'parsed',
    parse_error = null,
    parsed_at = now(),
    parse_lease_expires_at = null,
    is_primary = true
  where id = p_resume_id
    and user_id = v_user_id;
end;
$$;

-- 6. Atomic, serialized per-section profile collection replacement RPCs
create or replace function public.replace_user_work_experiences(p_items jsonb)
returns setof public.work_experiences
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS_PAYLOAD';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('work_experiences'));

  delete from public.work_experiences where user_id = v_user_id;

  if jsonb_array_length(p_items) > 0 then
    return query
    insert into public.work_experiences (
      user_id, company, title, start_date, end_date, is_current, responsibilities, sort_order
    )
    select
      v_user_id,
      trim(item->>'company'),
      trim(item->>'title'),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      case
        when coalesce((item->>'is_current')::boolean, false) then null
        else nullif(trim(coalesce(item->>'end_date', '')), '')
      end,
      coalesce((item->>'is_current')::boolean, false),
      coalesce(
        array(
          select trim(val)
          from jsonb_array_elements_text(coalesce(item->'responsibilities', '[]'::jsonb)) as val
          where trim(val) <> ''
        ),
        '{}'::text[]
      ),
      ord::integer - 1
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
    returning *;
  end if;
end;
$$;

create or replace function public.replace_user_educations(p_items jsonb)
returns setof public.educations
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS_PAYLOAD';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('educations'));

  delete from public.educations where user_id = v_user_id;

  if jsonb_array_length(p_items) > 0 then
    return query
    insert into public.educations (
      user_id, institution, degree, field_of_study, start_date, end_date, description, sort_order
    )
    select
      v_user_id,
      trim(item->>'institution'),
      nullif(trim(coalesce(item->>'degree', '')), ''),
      nullif(trim(coalesce(item->>'field_of_study', '')), ''),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      nullif(trim(coalesce(item->>'end_date', '')), ''),
      nullif(trim(coalesce(item->>'description', '')), ''),
      ord::integer - 1
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
    returning *;
  end if;
end;
$$;

create or replace function public.replace_user_skills(p_items jsonb)
returns setof public.skills
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS_PAYLOAD';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('skills'));

  delete from public.skills where user_id = v_user_id;

  if jsonb_array_length(p_items) > 0 then
    return query
    insert into public.skills (user_id, name, category, sort_order)
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'category', '')), ''),
      ord::integer - 1
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
    returning *;
  end if;
end;
$$;

create or replace function public.replace_user_projects(p_items jsonb)
returns setof public.projects
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS_PAYLOAD';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('projects'));

  delete from public.projects where user_id = v_user_id;

  if jsonb_array_length(p_items) > 0 then
    return query
    insert into public.projects (
      user_id, name, description, url, start_date, end_date, technologies, sort_order
    )
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'description', '')), ''),
      nullif(trim(coalesce(item->>'url', '')), ''),
      nullif(trim(coalesce(item->>'start_date', '')), ''),
      nullif(trim(coalesce(item->>'end_date', '')), ''),
      coalesce(
        array(
          select trim(val)
          from jsonb_array_elements_text(coalesce(item->'technologies', '[]'::jsonb)) as val
          where trim(val) <> ''
        ),
        '{}'::text[]
      ),
      ord::integer - 1
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
    returning *;
  end if;
end;
$$;

create or replace function public.replace_user_certifications(p_items jsonb)
returns setof public.certifications
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS_PAYLOAD';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('certifications'));

  delete from public.certifications where user_id = v_user_id;

  if jsonb_array_length(p_items) > 0 then
    return query
    insert into public.certifications (
      user_id, name, issuer, issue_date, expiry_date, credential_url, sort_order
    )
    select
      v_user_id,
      trim(item->>'name'),
      nullif(trim(coalesce(item->>'issuer', '')), ''),
      nullif(trim(coalesce(item->>'issue_date', '')), ''),
      nullif(trim(coalesce(item->>'expiry_date', '')), ''),
      nullif(trim(coalesce(item->>'credential_url', '')), ''),
      ord::integer - 1
    from jsonb_array_elements(p_items) with ordinality as t(item, ord)
    returning *;
  end if;
end;
$$;

-- 7. Atomic primary resume selection (flags + profiles.active_resume_id)
create or replace function public.set_primary_resume(p_resume_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_resume public.resumes%rowtype;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resumes_primary'));

  select *
  into v_resume
  from public.resumes r
  where r.id = p_resume_id
    and r.user_id = v_user_id
    and r.deleted_at is null
  for update;

  if not found then
    raise exception 'RESUME_NOT_FOUND';
  end if;

  if v_resume.parse_status <> 'parsed' then
    raise exception 'ONLY_PARSED_RESUME_CAN_BE_PRIMARY';
  end if;

  update public.resumes
  set is_primary = false
  where user_id = v_user_id
    and id <> p_resume_id
    and deleted_at is null
    and is_primary = true;

  update public.resumes
  set is_primary = true
  where id = p_resume_id
    and user_id = v_user_id;

  update public.profiles
  set active_resume_id = p_resume_id
  where id = v_user_id;
end;
$$;

-- 8. Recoverable resume deletion (mark deleted + promote newest parsed replacement atomically)
create or replace function public.mark_resume_for_deletion(p_resume_id uuid)
returns table (
  storage_path text,
  marked boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_resume public.resumes%rowtype;
  v_replacement_id uuid;
  v_current_active uuid;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resumes_primary'));

  select *
  into v_resume
  from public.resumes r
  where r.id = p_resume_id
    and r.user_id = v_user_id
  for update;

  if not found then
    return;
  end if;

  update public.resumes
  set
    deleted_at = coalesce(deleted_at, now()),
    is_primary = false,
    parse_lease_expires_at = null
  where id = p_resume_id
    and user_id = v_user_id;

  select active_resume_id
  into v_current_active
  from public.profiles
  where id = v_user_id
  for update;

  if v_resume.is_primary or v_current_active = p_resume_id then
    select r.id
    into v_replacement_id
    from public.resumes r
    where r.user_id = v_user_id
      and r.id <> p_resume_id
      and r.deleted_at is null
      and r.parse_status = 'parsed'
    order by r.created_at desc
    limit 1;

    if v_replacement_id is not null then
      update public.resumes
      set is_primary = true
      where id = v_replacement_id
        and user_id = v_user_id;

      update public.profiles
      set active_resume_id = v_replacement_id
      where id = v_user_id;
    else
      update public.profiles
      set active_resume_id = null
      where id = v_user_id;
    end if;
  end if;

  return query select v_resume.storage_path, true;
end;
$$;

create or replace function public.finalize_resume_deletion(p_resume_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  delete from public.resumes
  where id = p_resume_id
    and user_id = v_user_id
    and deleted_at is not null;

  return found;
end;
$$;

-- Restrict RPC execution to authenticated users only
revoke execute on function public.claim_resume_parse_attempt(uuid, uuid, integer) from public, anon;
revoke execute on function public.save_resume_extracted_text(uuid, uuid, text) from public, anon;
revoke execute on function public.fail_resume_parse_attempt(uuid, uuid, text) from public, anon;
revoke execute on function public.save_parsed_resume_import(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.replace_user_work_experiences(jsonb) from public, anon;
revoke execute on function public.replace_user_educations(jsonb) from public, anon;
revoke execute on function public.replace_user_skills(jsonb) from public, anon;
revoke execute on function public.replace_user_projects(jsonb) from public, anon;
revoke execute on function public.replace_user_certifications(jsonb) from public, anon;
revoke execute on function public.set_primary_resume(uuid) from public, anon;
revoke execute on function public.mark_resume_for_deletion(uuid) from public, anon;
revoke execute on function public.finalize_resume_deletion(uuid) from public, anon;

grant execute on function public.claim_resume_parse_attempt(uuid, uuid, integer) to authenticated;
grant execute on function public.save_resume_extracted_text(uuid, uuid, text) to authenticated;
grant execute on function public.fail_resume_parse_attempt(uuid, uuid, text) to authenticated;
grant execute on function public.save_parsed_resume_import(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.replace_user_work_experiences(jsonb) to authenticated;
grant execute on function public.replace_user_educations(jsonb) to authenticated;
grant execute on function public.replace_user_skills(jsonb) to authenticated;
grant execute on function public.replace_user_projects(jsonb) to authenticated;
grant execute on function public.replace_user_certifications(jsonb) to authenticated;
grant execute on function public.set_primary_resume(uuid) to authenticated;
grant execute on function public.mark_resume_for_deletion(uuid) to authenticated;
grant execute on function public.finalize_resume_deletion(uuid) to authenticated;

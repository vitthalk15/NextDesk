-- Migration: resume_admission_and_lifecycle_fixes
-- Addresses PR #2 review findings:
--   1. Atomic initial upload admission sharing the resume_parse_claim lock
--   2. Consistent-snapshot onboarding gate RPC prioritizing active leases
--   3. Payload validation before DELETE in all replace_user_* RPCs and save_parsed_resume_import
--   4. Lease expiry enforcement in save_resume_extracted_text & save_parsed_resume_import
--   5. Concurrent profile modification & empty-section protection in save_parsed_resume_import

alter table public.resumes
  add column if not exists parse_profile_baseline_at timestamptz;

-- 1. Atomic first-upload admission using the same per-user lock as claim_resume_parse_attempt
create or replace function public.admit_resume_upload(
  p_file_name text,
  p_storage_path text,
  p_file_size bigint,
  p_mime_type text,
  p_attempt_token uuid,
  p_lease_seconds integer default 120
)
returns table (
  admitted boolean,
  resume_id uuid,
  file_name text,
  active_resume_id uuid,
  active_file_name text,
  active_lease_expires_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_active record;
  v_inserted record;
  v_baseline_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  if p_attempt_token is null then
    raise exception 'INVALID_ATTEMPT_TOKEN';
  end if;

  -- Share the exact same per-user parse lock as claim_resume_parse_attempt
  perform pg_advisory_xact_lock(hashtext(v_user_id::text), hashtext('resume_parse_claim'));

  select
    r.id,
    r.file_name,
    r.parse_lease_expires_at
  into v_active
  from public.resumes r
  where r.user_id = v_user_id
    and r.deleted_at is null
    and r.parse_status = 'pending'
    and r.parse_attempt_token is not null
    and r.parse_lease_expires_at is not null
    and r.parse_lease_expires_at >= now()
  order by r.parse_lease_expires_at desc, r.created_at desc
  limit 1;

  if found then
    return query select
      false,
      null::uuid,
      null::text,
      v_active.id,
      v_active.file_name,
      v_active.parse_lease_expires_at;
    return;
  end if;

  select p.updated_at
  into v_baseline_updated_at
  from public.profiles p
  where p.id = v_user_id;

  insert into public.resumes (
    user_id,
    file_name,
    storage_path,
    file_size,
    mime_type,
    parse_status,
    parse_attempt_token,
    parse_lease_expires_at,
    parse_profile_baseline_at,
    is_primary
  )
  values (
    v_user_id,
    p_file_name,
    p_storage_path,
    p_file_size,
    p_mime_type,
    'pending',
    p_attempt_token,
    now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 30)),
    v_baseline_updated_at,
    false
  )
  returning id, public.resumes.file_name
  into v_inserted;

  return query select
    true,
    v_inserted.id,
    v_inserted.file_name,
    null::uuid,
    null::text,
    null::timestamptz;
end;
$$;

-- 2. Single-snapshot onboarding gate query prioritizing active parse leases
create or replace function public.get_onboarding_gate_status()
returns table (
  onboarding_completed boolean,
  resume_count integer,
  active_pending_id uuid,
  active_pending_file_name text,
  active_pending_lease_expires_at timestamptz,
  failed_id uuid,
  failed_file_name text,
  failed_error text
)
language sql
security invoker
set search_path = ''
as $$
  with current_user_id as (
    select (select auth.uid()) as uid
  ),
  profile_state as (
    select (p.onboarding_completed_at is not null) as is_completed
    from public.profiles p, current_user_id u
    where u.uid is not null
      and p.id = u.uid
  ),
  active_resumes as (
    select
      r.id,
      r.file_name,
      r.parse_status,
      r.parse_error,
      r.parse_attempt_token,
      r.parse_lease_expires_at,
      r.created_at
    from public.resumes r, current_user_id u
    where u.uid is not null
      and r.user_id = u.uid
      and r.deleted_at is null
  ),
  active_lease as (
    select
      ar.id,
      ar.file_name,
      ar.parse_lease_expires_at
    from active_resumes ar
    where ar.parse_status = 'pending'
      and ar.parse_attempt_token is not null
      and ar.parse_lease_expires_at is not null
      and ar.parse_lease_expires_at >= now()
    order by ar.parse_lease_expires_at desc, ar.created_at desc
    limit 1
  ),
  latest_failed as (
    select
      ar.id,
      ar.file_name,
      coalesce(
        ar.parse_error,
        'The previous resume parsing attempt expired or failed. Please retry.'
      ) as err
    from active_resumes ar
    where not exists (select 1 from active_lease)
      and ar.parse_status in ('failed', 'pending')
    order by ar.created_at desc
    limit 1
  )
  select
    coalesce((select ps.is_completed from profile_state ps), false) as onboarding_completed,
    (select count(*)::integer from active_resumes) as resume_count,
    (select al.id from active_lease al) as active_pending_id,
    (select al.file_name from active_lease al) as active_pending_file_name,
    (select al.parse_lease_expires_at from active_lease al) as active_pending_lease_expires_at,
    (select lf.id from latest_failed lf) as failed_id,
    (select lf.file_name from latest_failed lf) as failed_file_name,
    (select lf.err from latest_failed lf) as failed_error
  from current_user_id u
  where u.uid is not null;
$$;

-- 3. Update claim_resume_parse_attempt to capture profile baseline timestamp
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

-- 4. Enforce active lease in save_resume_extracted_text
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

-- 5. Enforce JSON validation before delete, active lease expiry, concurrent edit protection,
--    and non-destructive empty-section handling in save_parsed_resume_import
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

-- 6. Validate p_items is a JSON array BEFORE deleting in all replace_user_* RPCs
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

revoke execute on function public.admit_resume_upload(text, text, bigint, text, uuid, integer) from public, anon;
revoke execute on function public.get_onboarding_gate_status() from public, anon;

grant execute on function public.admit_resume_upload(text, text, bigint, text, uuid, integer) to authenticated;
grant execute on function public.get_onboarding_gate_status() to authenticated;

-- Migration: resume_onboarding_schema
-- Extends profiles, updates resumes, creates normalized child tables with RLS,
-- and enforces 5 MB PDF/DOCX limits on private resumes storage bucket.

-- 1. Extend profiles table
alter table public.profiles
  add column if not exists phone text,
  add column if not exists location text,
  add column if not exists headline text,
  add column if not exists professional_summary text,
  add column if not exists linkedin_url text,
  add column if not exists github_url text,
  add column if not exists website_url text,
  add column if not exists additional_links jsonb not null default '[]'::jsonb,
  add column if not exists onboarding_completed_at timestamptz;

-- Backfill professional_summary and onboarding_completed_at from prior columns if present
update public.profiles
set
  professional_summary = coalesce(professional_summary, summary),
  onboarding_completed_at = case
    when onboarding_completed_at is null and onboarding_completed = true then updated_at
    else onboarding_completed_at
  end
where professional_summary is null or (onboarding_completed_at is null and onboarding_completed = true);

-- 2. Update resumes table with parsed_at and parse_error
alter table public.resumes
  add column if not exists parsed_at timestamptz,
  add column if not exists parse_error text;

update public.resumes
set parsed_at = coalesce(parsed_at, created_at)
where parse_status = 'parsed' and parsed_at is null;

-- 3. Create normalized child tables
create table if not exists public.work_experiences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company text not null,
  title text not null,
  start_date text,
  end_date text,
  is_current boolean not null default false,
  responsibilities text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists work_experiences_user_id_sort_idx
  on public.work_experiences (user_id, sort_order);

alter table public.work_experiences enable row level security;
grant select, insert, update, delete on public.work_experiences to authenticated;

create policy "Users can view own work_experiences"
  on public.work_experiences for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own work_experiences"
  on public.work_experiences for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own work_experiences"
  on public.work_experiences for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own work_experiences"
  on public.work_experiences for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger work_experiences_set_updated_at
  before update on public.work_experiences
  for each row
  execute function private.set_updated_at();

create table if not exists public.educations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  institution text not null,
  degree text,
  field_of_study text,
  start_date text,
  end_date text,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists educations_user_id_sort_idx
  on public.educations (user_id, sort_order);

alter table public.educations enable row level security;
grant select, insert, update, delete on public.educations to authenticated;

create policy "Users can view own educations"
  on public.educations for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own educations"
  on public.educations for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own educations"
  on public.educations for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own educations"
  on public.educations for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger educations_set_updated_at
  before update on public.educations
  for each row
  execute function private.set_updated_at();

create table if not exists public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists skills_user_id_sort_idx
  on public.skills (user_id, sort_order);

alter table public.skills enable row level security;
grant select, insert, update, delete on public.skills to authenticated;

create policy "Users can view own skills"
  on public.skills for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own skills"
  on public.skills for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own skills"
  on public.skills for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own skills"
  on public.skills for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger skills_set_updated_at
  before update on public.skills
  for each row
  execute function private.set_updated_at();

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  url text,
  start_date text,
  end_date text,
  technologies text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_id_sort_idx
  on public.projects (user_id, sort_order);

alter table public.projects enable row level security;
grant select, insert, update, delete on public.projects to authenticated;

create policy "Users can view own projects"
  on public.projects for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own projects"
  on public.projects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own projects"
  on public.projects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own projects"
  on public.projects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger projects_set_updated_at
  before update on public.projects
  for each row
  execute function private.set_updated_at();

create table if not exists public.certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  issuer text,
  issue_date text,
  expiry_date text,
  credential_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists certifications_user_id_sort_idx
  on public.certifications (user_id, sort_order);

alter table public.certifications enable row level security;
grant select, insert, update, delete on public.certifications to authenticated;

create policy "Users can view own certifications"
  on public.certifications for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own certifications"
  on public.certifications for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own certifications"
  on public.certifications for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own certifications"
  on public.certifications for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger certifications_set_updated_at
  before update on public.certifications
  for each row
  execute function private.set_updated_at();

-- 4. Update private resumes bucket limits to 5 MB and PDF/DOCX MIME types
update storage.buckets
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
where id = 'resumes';

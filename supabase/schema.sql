-- Record Secure — Supabase PostgreSQL Schema
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- All tables enable Row Level Security (RLS) with no public policies so data
-- is only accessed by your Record Secure server using SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.app_settings (
  id text primary key,
  program_name text not null default 'Friday Training Program',
  cohort text not null default 'Cohort 2026',
  schema_version integer not null default 3,
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id text primary key,
  name text not null,
  role text not null default 'General',
  email text not null default '',
  phone text not null default '',
  joined_at text not null default '',
  sort_order integer not null default 0
);

create table if not exists public.student_private_details (
  student_id text primary key references public.students(id) on delete cascade,
  weight text not null default '',
  age text not null default '',
  date_of_birth text not null default ''
);

create table if not exists public.training_sessions (
  id text primary key,
  title text not null,
  date text not null,
  start_time text not null default '09:00',
  end_time text not null default '12:00',
  location text not null default '',
  instructor text not null default '',
  locked boolean not null default false,
  access_code text not null,
  require_access_code boolean not null default true,
  meet_url text,
  meet_code text,
  sort_order integer not null default 0
);

create table if not exists public.attendance_records (
  session_id text not null references public.training_sessions(id) on delete cascade,
  student_id text not null references public.students(id) on delete cascade,
  status text not null check (status in ('present', 'absent', 'unmarked')),
  timestamp text,
  marked_at text,
  training_date text,
  code_date_tag text,
  note text not null default '',
  primary key (session_id, student_id)
);

create table if not exists public.admin_credentials (
  id text primary key,
  salt text not null,
  hash text not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
alter table public.students enable row level security;
alter table public.student_private_details enable row level security;
alter table public.training_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.admin_credentials enable row level security;

grant all on table public.app_settings to service_role;
grant all on table public.students to service_role;
grant all on table public.student_private_details to service_role;
grant all on table public.training_sessions to service_role;
grant all on table public.attendance_records to service_role;
grant all on table public.admin_credentials to service_role;

notify pgrst, 'reload schema';

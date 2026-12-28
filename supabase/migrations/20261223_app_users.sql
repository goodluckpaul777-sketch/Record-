-- Record Secure — Front-page user accounts table
-- Run this once in your Supabase Dashboard -> SQL Editor.

create table if not exists public.app_users (
  id text primary key,
  name text not null,
  name_key text not null unique,
  salt text not null,
  hash text not null,
  created_at timestamptz not null default now()
);

alter table public.app_users enable row level security;
grant all on table public.app_users to service_role;

notify pgrst, 'reload schema';

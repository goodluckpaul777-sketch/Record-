-- Record Secure — Notice Board / Announcements table
-- Run this once in your Supabase Dashboard -> SQL Editor.

create table if not exists public.announcements (
  id text primary key,
  title text not null,
  body text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.announcements enable row level security;
grant all on table public.announcements to service_role;

notify pgrst, 'reload schema';

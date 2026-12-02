-- Orbit Workspace Schema for Supabase PostgreSQL
-- Automatically applied at server startup when SUPABASE_DB_URL is set,
-- or run once in the Supabase SQL Editor.

create table if not exists public.orbit_tasks (
  id text not null,
  user_id text not null,
  title text not null,
  prompt text not null,
  updated_at_label text not null default 'Just now',
  status text not null default 'Completed',
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.orbit_schedules (
  id text not null,
  user_id text not null,
  title text not null,
  cadence text not null,
  next_run text not null,
  next_run_at text,
  enabled boolean not null default true,
  icon_type text not null default 'doc',
  last_run_at text,
  last_run_at_iso text,
  last_summary text,
  prompt text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.orbit_schedules add column if not exists next_run_at text;
alter table public.orbit_schedules add column if not exists last_run_at_iso text;
alter table public.orbit_schedules add column if not exists last_summary text;
alter table public.orbit_schedules add column if not exists prompt text;

create table if not exists public.orbit_automations (
  id text not null,
  user_id text not null,
  trigger_text text not null,
  action_text text not null,
  enabled boolean not null default true,
  run_count integer not null default 0,
  last_run_at text,
  last_run_at_iso text,
  last_summary text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.orbit_automations add column if not exists last_run_at text;
alter table public.orbit_automations add column if not exists last_run_at_iso text;
alter table public.orbit_automations add column if not exists last_summary text;

create table if not exists public.orbit_library_files (
  id text not null,
  user_id text not null,
  name text not null,
  type_label text not null,
  extension text not null,
  added_date text not null,
  location text not null default 'In workspace',
  size_label text not null default '0 KB',
  summary text,
  mime_type text,
  content text,
  base64_data text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.orbit_library_files add column if not exists mime_type text;
alter table public.orbit_library_files add column if not exists content text;
alter table public.orbit_library_files add column if not exists base64_data text;

create table if not exists public.orbit_integrations (
  id text not null,
  user_id text not null,
  connected boolean not null default false,
  last_synced text,
  external_account_id text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.orbit_settings (
  user_id text primary key,
  privacy jsonb not null default '{}'::jsonb,
  profile jsonb not null default '{}'::jsonb,
  preferences jsonb not null default '{}'::jsonb,
  notifications jsonb not null default '{}'::jsonb,
  notifications_feed jsonb not null default '[]'::jsonb,
  tabs_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.orbit_settings add column if not exists notifications_feed jsonb not null default '[]'::jsonb;
alter table public.orbit_settings add column if not exists tabs_state jsonb not null default '{}'::jsonb;

create table if not exists public.orbit_run_history (
  id text not null,
  user_id text not null,
  kind text not null default 'schedule',
  source_id text not null default '',
  title text not null,
  trigger_or_cadence text not null default '',
  executed_at text not null,
  executed_at_label text not null default 'Just now',
  duration_ms integer not null default 0,
  live boolean not null default false,
  summary text not null default '',
  event_type text,
  sources jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.orbit_feedback (
  id text primary key,
  user_id text,
  user_email text,
  category text not null default 'general',
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.orbit_tasks enable row level security;
alter table public.orbit_schedules enable row level security;
alter table public.orbit_automations enable row level security;
alter table public.orbit_library_files enable row level security;
alter table public.orbit_integrations enable row level security;
alter table public.orbit_settings enable row level security;
alter table public.orbit_run_history enable row level security;
alter table public.orbit_feedback enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'orbit_tasks' and policyname = 'orbit_tasks_owner') then
    create policy orbit_tasks_owner on public.orbit_tasks for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_schedules' and policyname = 'orbit_schedules_owner') then
    create policy orbit_schedules_owner on public.orbit_schedules for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_automations' and policyname = 'orbit_automations_owner') then
    create policy orbit_automations_owner on public.orbit_automations for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_library_files' and policyname = 'orbit_library_files_owner') then
    create policy orbit_library_files_owner on public.orbit_library_files for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_integrations' and policyname = 'orbit_integrations_owner') then
    create policy orbit_integrations_owner on public.orbit_integrations for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_settings' and policyname = 'orbit_settings_owner') then
    create policy orbit_settings_owner on public.orbit_settings for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_run_history' and policyname = 'orbit_run_history_owner') then
    create policy orbit_run_history_owner on public.orbit_run_history for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'orbit_feedback' and policyname = 'orbit_feedback_owner') then
    create policy orbit_feedback_owner on public.orbit_feedback for all using (auth.uid()::text = user_id) with check (auth.uid()::text = user_id or user_id is null);
  end if;
end $$;

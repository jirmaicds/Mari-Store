-- Mari Store — shared items table
-- Run this in the Supabase SQL editor (or via the CLI).

create extension if not exists "pgcrypto";

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price numeric not null default 0,
  unit text not null default 'kg',
  category text not null default 'Other'
);

alter table public.items enable row level security;

-- Enable Realtime so inserts/updates/deletes push to all connected devices
alter publication supabase_realtime add table public.items;

-- Any signed-in user can read the shared items
drop policy if exists items_read on public.items;
create policy "items_read" on public.items
  for select to authenticated using (true);

-- Any signed-in user can add / update / delete (shared, editable list)
drop policy if exists items_write on public.items;
create policy "items_write" on public.items
  for all to authenticated
  using (true)
  with check (true);

-- Allow anonymous access (used by this app's anon key)
drop policy if exists "items_read_anon" on public.items;
create policy "items_read_anon" on public.items
  for select to anon using (true);

drop policy if exists "items_write_anon" on public.items;
create policy "items_write_anon" on public.items
  for all to anon using (true) with check (true);

-- Seed default items
insert into public.items (name, price, unit, category)
values
  ('Potato',0,'kg','Vegetables'),('Kalamansi',0,'kg','Fruits'),('Kalabasa',0,'kg','Vegetables'),('Sili',0,'kg','Vegetables'),
  ('Sili Green',0,'kg','Vegetables'),('Lemon',0,'kg','Fruits'),('Kangkong',0,'kg','Vegetables'),('Okra',0,'kg','Vegetables'),
  ('Talong',0,'kg','Vegetables'),('Bawang',0,'kg','Vegetables'),('Sibuyas',0,'kg','Vegetables'),('Kamatis',0,'kg','Vegetables'),
  ('Pipino',0,'kg','Vegetables'),('Brocoli',0,'kg','Vegetables'),('Cabbage',0,'kg','Vegetables'),('Carrots',0,'kg','Vegetables'),
  ('Bellpepper',0,'kg','Vegetables')
on conflict (name) do nothing;
create table if not exists public.app_auth (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.app_auth enable row level security;

drop policy if exists "Anyone can read app auth hash" on public.app_auth;
create policy "Anyone can read app auth hash" on public.app_auth
  for select using (true);

drop policy if exists "Anyone can insert app auth code" on public.app_auth;
create policy "Anyone can insert app auth code" on public.app_auth
  for insert with check (true);

-- Verify the entered code against the stored bcrypt hash
create or replace function public.verify_auth_code(p_code text)
returns boolean
language sql
security definer
as $$
  select exists (
    select 1 from public.app_auth
    where crypt(p_code, code_hash) = code_hash
    limit 1
  );
$$;

-- First-time setup: store the code hash only when no code exists yet
create or replace function public.setup_auth_code(p_code text)
returns void
language sql
security definer
as $$
  insert into public.app_auth (code_hash)
  select crypt(p_code, gen_salt('bf'))
  where not exists (select 1 from public.app_auth);
$$;


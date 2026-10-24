-- Mari Store — shared global catalog + auth helpers
-- Run this in the Supabase SQL editor (or via the CLI).

create extension if not exists "pgcrypto";

create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  custom_name text,
  image_uri text,
  price numeric not null default 0,
  market_price numeric not null default 0,
  unit text not null default 'kg',
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migration: add the unit column to an existing table (safe if already present).
alter table public.catalog_items add column if not exists unit text not null default 'kg';

create index if not exists catalog_items_name_idx on public.catalog_items(name);

alter table public.catalog_items enable row level security;

-- Any signed-in user can read the shared catalog
drop policy if exists catalog_read on public.catalog_items;
create policy "catalog_read" on public.catalog_items
  for select to authenticated using (true);

-- Any signed-in user can add / update / delete (shared, editable list)
drop policy if exists catalog_write on public.catalog_items;
create policy "catalog_write" on public.catalog_items
  for all to authenticated
  using (true)
  with check (true);

-- Seed default commodities (price/market default to 0 so the "no price" alert shows)
insert into public.catalog_items (name, price, market_price)
values
  ('Potato',0,0),('Kalamansi',0,0),('Kalabasa',0,0),('Sili',0,0),
  ('Sili Green',0,0),('Lemon',0,0),('Kangkong',0,0),('Okra',0,0),
  ('Talong',0,0),('Bawang',0,0),('Sibuyas',0,0),('Kamatis',0,0),
  ('Pipino',0,0),('Brocoli',0,0),('Cabbage',0,0),('Carrots',0,0),
  ('Bellpepper',0,0)
on conflict (name) do nothing;

-- App authentication code (single shared code, stored as a bcrypt hash)
-- Replaces username/password + Supabase Auth email flows.
-- ============================================================================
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

-- Catalog is now accessed via the app code, not Supabase Auth, so allow anon.
create policy "catalog_read_anon" on public.catalog_items
  for select to anon using (true);

create policy "catalog_write_anon" on public.catalog_items
  for all to anon using (true) with check (true);

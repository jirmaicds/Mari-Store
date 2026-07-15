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
  updated_by uuid references auth.users(id),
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

-- Username login helper (used by app.js sign-in)
create or replace function public.get_email_by_username(p_username text)
returns text
language sql
security definer
set search_path = public
as $$
  select email from auth.users
  where raw_user_meta_data->>'username' = p_username
  limit 1;
$$;

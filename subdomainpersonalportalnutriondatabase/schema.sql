-- Run this once in the Supabase SQL editor (project: "nutrition personal links").
-- Creates the table that stores each first-time visitor's name + phone per site.

create table if not exists public.members (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null,
  site       text not null,            -- 'sonikumari' | 'vegan' | future links
  created_at timestamptz not null default now()
);

create index if not exists members_site_idx  on public.members (site);
create index if not exists members_phone_idx on public.members (phone);

-- Diet preference, set by the member in the Profile panel (bikramdemo portal).
-- 'plant' = strictly plant-based/vegan · 'veg' = Indian veg, dairy allowed ·
-- 'nonveg' = no restriction, any food searchable. NULL = not set yet, treated
-- as unrestricted. Nullable + additive, so it is safe for the other tenants.
alter table public.members add column if not exists diet text;

-- Lock the table down: no public/anon access. Only the backend, which uses the
-- service-role key, can read/write (service_role bypasses row-level security).
alter table public.members enable row level security;

-- Every meaningful action a visitor takes, for the future analytics dashboard:
-- which module/box they tapped, meal-plan days viewed, questions asked, recipes
-- searched, etc. `detail` is flexible JSON so new event types need no migration.
create table if not exists public.events (
  id         bigint generated always as identity primary key,
  member_id  uuid,                    -- links to members.id (may be null for old sessions)
  name       text,                    -- denormalised so the dashboard needs no join
  phone      text,
  site       text,                    -- 'sonikumari' | 'vegan' | future links
  type       text not null,           -- 'open_module' | 'meal_plan' | 'question' | 'recipe' | 'ingredients' | 'register'
  detail     jsonb not null default '{}'::jsonb,  -- { module } / { day } / { text } / { dish } …
  created_at timestamptz not null default now()
);
create index if not exists events_site_idx    on public.events (site);
create index if not exists events_type_idx    on public.events (type);
create index if not exists events_member_idx  on public.events (member_id);
create index if not exists events_created_idx on public.events (created_at desc);

alter table public.events enable row level security;

-- Per-member meal plans uploaded by the nutritionist as a PDF (see
-- /api/admin/meal-plan/upload). `plan` holds the parsed day-wise structure the
-- apps render; `source_text` is the raw PDF text, kept so meal alternatives can
-- be grounded in the nutritionist's own document. The newest row for a member is
-- their current plan — older rows remain as history.
create table if not exists public.meal_plans (
  id          uuid primary key default gen_random_uuid(),
  site        text not null,           -- 'sonam' | future links
  member_id   uuid not null,           -- links to members.id
  title       text,                    -- 'Weight Management · Week 3'
  plan        jsonb not null default '{}'::jsonb,
  source_text text,                    -- extracted PDF text (grounding)
  file_name   text,
  created_at  timestamptz not null default now()
);
create index if not exists meal_plans_member_idx on public.meal_plans (member_id, created_at desc);
create index if not exists meal_plans_site_idx   on public.meal_plans (site);

alter table public.meal_plans enable row level security;

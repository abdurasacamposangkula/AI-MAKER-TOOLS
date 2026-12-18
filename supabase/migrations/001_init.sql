-- Standalone Supabase PostgreSQL migration (for optional external Supabase deployments)
-- In AI Studio, this schema is managed automatically by Drizzle ORM on Cloud SQL for PostgreSQL.

create table if not exists public.users (
  id serial primary key,
  uid text not null unique,
  email text not null,
  display_name text,
  role text not null default 'creator',
  created_at timestamp not null default now()
);

create table if not exists public.ai_providers (
  id serial primary key,
  slug text not null unique,
  name text not null,
  provider_type text not null,
  base_url text not null,
  default_model text not null,
  available_models text not null default '[]',
  secret_env_var text not null default '',
  auth_header_type text not null default 'bearer',
  is_enabled boolean not null default true,
  priority integer not null default 10,
  timeout_ms integer not null default 15000,
  max_tokens integer not null default 2048,
  last_status text not null default 'untested',
  last_latency_ms integer,
  last_error text,
  last_checked_at timestamp,
  created_by_user_id integer references public.users(id),
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.studio_projects (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  title text not null,
  aspect_ratio text not null default '16:9',
  style_preset text not null default 'Cel-Shaded Anime',
  fps integer not null default 24,
  logline text not null,
  storyboard_json text not null default '[]',
  provider_slug text not null,
  model_used text not null,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.provider_health_logs (
  id serial primary key,
  provider_id integer not null references public.ai_providers(id) on delete cascade,
  status text not null,
  latency_ms integer,
  models_count integer not null default 0,
  message text not null,
  checked_by_user_id integer references public.users(id),
  checked_at timestamp not null default now()
);

alter table public.users enable row level security;
alter table public.ai_providers enable row level security;
alter table public.studio_projects enable row level security;
alter table public.provider_health_logs enable row level security;

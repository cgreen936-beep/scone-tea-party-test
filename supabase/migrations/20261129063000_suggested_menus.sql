-- One library row for Sarah's suggested menus.
-- The server uses the secret key. The browser never receives that key.

create table if not exists public.suggested_menus (
  id text primary key,
  payload jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.suggested_menus enable row level security;

grant select, insert, update, delete on table public.suggested_menus to service_role;

-- Suppliers, ingredient stock, and corporate invoice records.
-- Row level security is enabled and no public policy is added.
-- The server uses the secret key. That key is never sent to the browser.

create table if not exists public.suppliers (
  id text primary key,
  supplier text not null,
  name text not null,
  pack_label text not null default '',
  cost numeric(12, 2) not null default 0,
  order_url text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.ingredient_desk (
  id text primary key,
  stock jsonb not null default '{}'::jsonb,
  catalogue_costs jsonb not null default '{}'::jsonb,
  ingredient_profiles jsonb not null default '{}'::jsonb,
  extra_ingredients jsonb not null default '[]'::jsonb,
  confirmed_ingredients jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.corporate_order_marks (
  order_id text primary key,
  payment text,
  invoice text,
  invoice_id text,
  reissue_count integer,
  due_date text,
  issue_date text,
  paid_date text,
  wix_note text,
  updated_at timestamptz not null default now()
);

create table if not exists public.corporate_submissions (
  order_id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.suppliers enable row level security;
alter table public.ingredient_desk enable row level security;
alter table public.corporate_order_marks enable row level security;
alter table public.corporate_submissions enable row level security;

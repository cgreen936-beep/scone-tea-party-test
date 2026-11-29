-- Let the server service role write the desk tables.
-- The publishable key stays blocked because row level security has no public policy.

alter table public.ingredient_desk add column if not exists recipes jsonb not null default '[]'::jsonb;

grant select, insert, update, delete on table public.suppliers to service_role;
grant select, insert, update, delete on table public.ingredient_desk to service_role;
grant select, insert, update, delete on table public.corporate_order_marks to service_role;
grant select, insert, update, delete on table public.corporate_submissions to service_role;

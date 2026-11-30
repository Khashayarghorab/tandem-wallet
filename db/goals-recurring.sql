-- Run once in the Supabase SQL editor (safe to run again). Savings goals and recurring bills/income.
create table if not exists public.wallet_goals (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 60),
  target_cents bigint not null check (target_cents between 1 and 9999999999),
  saved_cents bigint not null default 0 check (saved_cents between 0 and 9999999999),
  deadline date,
  created_at timestamptz not null default now()
);
create table if not exists public.wallet_recurring (
  id uuid primary key,
  kind text not null check (kind in ('income','expense')),
  description text not null check (length(trim(description)) between 1 and 120),
  cents bigint not null check (cents between 1 and 9999999999),
  person text not null references public.wallet_members(person),
  day int not null check (day between 1 and 28),
  category text, subcategory text, owner text check (owner in ('Shared','Mahnaz','Khashayar')),
  start_period text not null check (start_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  last_period text check (last_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((kind='expense' and category is not null and subcategory is not null and owner is not null) or (kind='income' and category is null and subcategory is null and owner is null))
);
do $$
declare t text;
begin
  foreach t in array array['wallet_goals','wallet_recurring'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select, insert, delete on public.%I to authenticated',t);
    execute format('drop policy if exists household_access on public.%I',t);
    execute format('create policy household_access on public.%I for all to authenticated using (exists(select 1 from public.wallet_members where user_id=(select auth.uid()))) with check (exists(select 1 from public.wallet_members where user_id=(select auth.uid())))',t);
  end loop;
end $$;
grant update(name,target_cents,saved_cents,deadline) on public.wallet_goals to authenticated;
grant update(kind,description,cents,person,day,category,subcategory,owner,active,last_period) on public.wallet_recurring to authenticated;

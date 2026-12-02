-- Run once in a dedicated Supabase project.
begin;
create table public.wallet_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  person text unique not null check (person in ('Mahnaz','Khashayar'))
);
create table public.wallet_categories (
  category text not null check (length(trim(category)) between 1 and 64),
  subcategory text not null check (length(trim(subcategory)) between 1 and 64),
  primary key (category, subcategory)
);
create table public.wallet_entries (
  id uuid primary key,
  date date not null,
  kind text not null check(kind in ('income','expense')),
  person text not null references public.wallet_members(person),
  description text not null check (length(trim(description)) between 1 and 120),
  cents bigint not null check(cents between 1 and 9999999999),
  category text, subcategory text, owner text check(owner in ('Shared','Mahnaz','Khashayar')),
  receipt uuid,
  need text check (need in ('need','want')),
  flag text check (flag in ('return','reimburse','follow_up')),
  note text check (note is null or length(note) <= 500),
  foreign key(category,subcategory) references public.wallet_categories,
  check ((kind='expense' and category is not null and subcategory is not null and owner is not null)
    or (kind<>'expense' and category is null and subcategory is null and owner is null))
);
create index wallet_entries_date on public.wallet_entries(date);
create index wallet_entries_receipt on public.wallet_entries(receipt);
create table public.wallet_limits (
  month text not null check(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  category text not null check(length(trim(category)) between 1 and 64),
  cents bigint not null check(cents between 1 and 9999999999),
  level text not null check(level in ('category','owner')),
  check(level <> 'owner' or category in ('Shared','Mahnaz','Khashayar')),
  primary key(month,level,category)
);
insert into public.wallet_categories
select category, unnest(subs) from (values
('Rent',array['Monthly rent','Parking']),
('Utilities',array['Electricity','Heating','Water','Internet','Phone']),
('Groceries',array['Food','Household supplies']),
('Transport',array['Transit','Fuel','Car maintenance']),
('Dining',array['Restaurants','Coffee']),
('Mahnaz’s expenses',array['Clothing','Health','Hobbies','Other']),
('Khashayar’s expenses',array['Clothing','Health','Hobbies','Other']),
('Other',array['General'])
) s(category,subs);
alter table public.wallet_members enable row level security;
revoke all on public.wallet_members from anon,authenticated;
grant select on public.wallet_members to authenticated;
create policy own_membership on public.wallet_members for select to authenticated using (user_id=(select auth.uid()));
do $$
declare t text;
begin
  foreach t in array array['wallet_categories','wallet_entries','wallet_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select,insert on public.%I to authenticated',t);
    execute format('create policy household_access on public.%I for all to authenticated using (exists(select 1 from public.wallet_members where user_id=(select auth.uid()))) with check (exists(select 1 from public.wallet_members where user_id=(select auth.uid())))',t);
  end loop;
end $$;
grant update(date,kind,person,description,cents,category,subcategory,owner,receipt,need,flag,note), delete on public.wallet_entries to authenticated;
grant update(cents) on public.wallet_limits to authenticated;
-- PostgREST upsert sets the supplied key columns as well.
grant update(month,level,category) on public.wallet_limits to authenticated;
create table public.wallet_settings (
  key text primary key check (key in ('receipt_rules')),
  value text not null check (length(value) <= 2000)
);
alter table public.wallet_settings enable row level security;
revoke all on public.wallet_settings from anon, authenticated;
grant select, insert, update(key,value) on public.wallet_settings to authenticated;
create policy household_access on public.wallet_settings for all to authenticated using (exists(select 1 from public.wallet_members where user_id=(select auth.uid()))) with check (exists(select 1 from public.wallet_members where user_id=(select auth.uid())));
commit;

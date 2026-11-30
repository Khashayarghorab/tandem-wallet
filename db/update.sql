-- Run once in the Supabase SQL editor (safe to run again).
-- 1) Receipt grouping + edit/delete permissions
alter table public.wallet_entries add column if not exists receipt uuid;
create index if not exists wallet_entries_receipt on public.wallet_entries(receipt);
grant update(date,kind,person,description,cents,category,subcategory,owner,receipt), delete on public.wallet_entries to authenticated;
-- 2) Shared receipt AI rules
create table if not exists public.wallet_settings (
  key text primary key check (key in ('receipt_rules')),
  value text not null check (length(value) <= 2000)
);
alter table public.wallet_settings enable row level security;
revoke all on public.wallet_settings from anon, authenticated;
grant select, insert, update(key,value) on public.wallet_settings to authenticated;
drop policy if exists household_access on public.wallet_settings;
create policy household_access on public.wallet_settings for all to authenticated
  using (exists(select 1 from public.wallet_members where user_id=(select auth.uid())))
  with check (exists(select 1 from public.wallet_members where user_id=(select auth.uid())));

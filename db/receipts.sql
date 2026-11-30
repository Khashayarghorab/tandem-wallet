-- Run once in the Supabase SQL editor. Groups receipt items and allows editing/deleting.
alter table public.wallet_entries add column if not exists receipt uuid;
create index if not exists wallet_entries_receipt on public.wallet_entries(receipt);
grant update(date,kind,person,description,cents,category,subcategory,owner,receipt), delete on public.wallet_entries to authenticated;

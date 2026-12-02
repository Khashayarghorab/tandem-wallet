-- Run once in the Supabase SQL editor. Adds Need/Want, flags (return, reimbursement, follow up) and notes.
alter table public.wallet_entries add column if not exists need text check (need in ('need','want'));
alter table public.wallet_entries add column if not exists flag text check (flag in ('return','reimburse','follow_up'));
alter table public.wallet_entries add column if not exists note text check (note is null or length(note) <= 500);
create index if not exists wallet_entries_flag on public.wallet_entries(flag) where flag is not null;
grant update(need,flag,note) on public.wallet_entries to authenticated;
notify pgrst, 'reload schema';

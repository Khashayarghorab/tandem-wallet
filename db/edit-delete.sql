-- Run once in the Supabase SQL editor to allow editing and deleting transactions.
grant update(date,kind,person,description,cents,category,subcategory,owner), delete on public.wallet_entries to authenticated;

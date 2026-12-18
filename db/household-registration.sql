create function public.register_wallet_member() returns trigger language plpgsql security definer set search_path = '' as $$
declare member_name text;
begin
  member_name := case lower(new.email)
    -- Put your two household email addresses here before you run this file.
    when 'partner-one@example.com' then 'Khashayar'
    when 'partner-two@example.com' then 'Mahnaz' end;
  if member_name is null then raise exception 'Registration is restricted to this household'; end if;
  insert into public.wallet_members(user_id,person) values(new.id,member_name);
  return new;
end;
$$;
revoke all on function public.register_wallet_member() from public, anon, authenticated;
create trigger register_wallet_member after insert on auth.users for each row execute function public.register_wallet_member();

-- Under-18 mode: lets the app know whether you're in it, so it can show
-- under-18 prompts. Only you learn this about yourself; is_verified_minor
-- stays hidden from everyone else (see the profiles migration).

create function public.am_i_under_18() returns boolean
language sql stable security definer set search_path = '' as $$
  select is_verified_minor from public.profiles where id = auth.uid()
$$;

revoke execute on function public.am_i_under_18() from public, anon, authenticated;
grant execute on function public.am_i_under_18() to authenticated;

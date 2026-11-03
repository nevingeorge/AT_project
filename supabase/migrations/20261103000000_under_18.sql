-- Under-18 mode and the age check at sign-up (see SPEC_UPDATES.md).
--
-- Age comes from the age range Apple or Google has on file for the phone, or
-- from a birth date the person types when the phone has none. Anyone shown
-- to be under 18 is in under-18 mode (the 150 cap). Nothing here is visible
-- to other people: the new columns aren't granted to clients.

alter table public.profiles
  -- Only when the age came from a typed birth date. Lets under-18 mode end
  -- on its own at 18.
  add column birth_date date,
  -- When we last learned the person's age; null until the age check is done.
  add column age_checked_at timestamptz;

-- is_verified_minor is still the switch an admin can also set by hand.
create function public.is_under_18(user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p.is_verified_minor and (p.birth_date is null or p.birth_date > current_date - interval '18 years')
  from public.profiles p where p.id = user_id
$$;

create or replace function public.connection_cap(user_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when public.is_under_18(user_id) then 150 else 250 end
$$;

-- Your own status, for the app: whether you're in under-18 mode, and whether
-- you still need to do the age check.
create function public.my_age_status() returns table (under_18 boolean, age_known boolean)
language sql stable security definer set search_path = '' as $$
  select public.is_under_18(p.id), p.age_checked_at is not null
  from public.profiles p where p.id = auth.uid()
$$;

-- The phone's age range, sent at sign-up and on each app start. upper_bound
-- is null for 18 and over. Under 18 always turns under-18 mode on; 18 and
-- over turns it off. Returns whether you're now in under-18 mode.
create function public.record_age_range(lower_bound int, upper_bound int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile';
  end if;
  if upper_bound < 13 then
    raise exception 'too_young';
  end if;
  if upper_bound < 18 then
    update public.profiles set is_verified_minor = true, birth_date = null, age_checked_at = now() where id = me;
  elsif lower_bound >= 18 then
    update public.profiles set is_verified_minor = false, birth_date = null, age_checked_at = now() where id = me;
  else
    raise exception 'invalid_age_range';
  end if;
  return public.is_under_18(me);
end;
$$;

-- The fallback when the phone has no age range. Only allowed once, so
-- someone in under-18 mode can't type a different year to leave it.
create function public.record_birth_date(birth date) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  checked timestamptz;
begin
  select age_checked_at into checked from public.profiles where id = me;
  if not found then
    raise exception 'no_profile';
  end if;
  if checked is not null then
    raise exception 'age_already_set';
  end if;
  if birth > current_date or birth < current_date - interval '120 years' then
    raise exception 'invalid_birth_date';
  end if;
  if birth > current_date - interval '13 years' then
    raise exception 'too_young';
  end if;
  update public.profiles
  set birth_date = birth, is_verified_minor = birth > current_date - interval '18 years', age_checked_at = now()
  where id = me;
  return public.is_under_18(me);
end;
$$;

revoke execute on function
  public.is_under_18(uuid),
  public.my_age_status(),
  public.record_age_range(int, int),
  public.record_birth_date(date)
from public, anon, authenticated;

grant execute on function
  public.my_age_status(),
  public.record_age_range(int, int),
  public.record_birth_date(date)
to authenticated;

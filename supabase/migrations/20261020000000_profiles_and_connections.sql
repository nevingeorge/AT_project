-- Stage 1: profiles and connections.
--
-- Clients never write to these tables directly except their own profile.
-- Connection changes go through the functions below so the caps
-- (250 adults, 150 verified under-18, see SPEC_UPDATES.md) can't be bypassed.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 50),
  bio text not null default '' check (char_length(bio) <= 280),
  -- Set only by an admin after age verification. Never writable by the user.
  is_verified_minor boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.connections (
  id bigint generated always as identity primary key,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester_id <> addressee_id)
);

-- One row per pair of people, whichever way the request went.
create unique index connections_pair_idx on public.connections
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index connections_requester_idx on public.connections (requester_id, status);
create index connections_addressee_idx on public.connections (addressee_id, status);

alter table public.profiles enable row level security;
alter table public.connections enable row level security;

-- Supabase grants everything on public tables to anon and authenticated by
-- default, so start from nothing and grant back only what's needed.
revoke all on public.profiles, public.connections from public, anon, authenticated;

-- is_verified_minor is left out on purpose: other people shouldn't learn
-- someone is a minor. Users read their own cap through my_connection_limit().
grant select (id, username, display_name, bio, created_at) on public.profiles to authenticated;
grant insert (id, username, display_name, bio) on public.profiles to authenticated;
grant update (username, display_name, bio) on public.profiles to authenticated;
grant select on public.connections to authenticated;

-- Profiles are private: you see your own, your connections', and those of
-- people who have sent you a request (so you can decide whether to accept).
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (
    select 1 from public.connections c
    where (c.status = 'accepted'
           and ((c.requester_id = (select auth.uid()) and c.addressee_id = profiles.id)
             or (c.addressee_id = (select auth.uid()) and c.requester_id = profiles.id)))
       or (c.status = 'pending'
           and c.requester_id = profiles.id and c.addressee_id = (select auth.uid()))
  )
);
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy connections_select on public.connections for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- Internal helpers (not callable by clients).

create function public.connection_cap(user_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when p.is_verified_minor then 150 else 250 end
  from public.profiles p where p.id = user_id
$$;

create function public.connection_count(user_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.connections c
  where c.status = 'accepted' and user_id in (c.requester_id, c.addressee_id)
$$;

-- Client functions. Errors are raised with a short code as the message,
-- which the app turns into friendly text.

create function public.send_connection_request(target_username text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  target uuid;
begin
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile';
  end if;
  select id into target from public.profiles where username = lower(trim(target_username));
  if target is null then
    raise exception 'user_not_found';
  end if;
  if target = me then
    raise exception 'cannot_connect_to_self';
  end if;
  if public.connection_count(me) >= public.connection_cap(me) then
    raise exception 'cap_reached';
  end if;
  insert into public.connections (requester_id, addressee_id) values (me, target);
exception
  when unique_violation then
    raise exception 'already_exists';
end;
$$;

create function public.respond_to_connection_request(request_id bigint, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  req public.connections;
begin
  select * into req from public.connections
  where id = request_id and addressee_id = me and status = 'pending'
  for update;
  if req.id is null then
    raise exception 'request_not_found';
  end if;

  if not accept then
    delete from public.connections where id = request_id;
    return;
  end if;

  -- Lock both people (in a fixed order, to avoid deadlocks) so two accepts
  -- running at once can't push either person past their cap.
  perform 1 from public.profiles
  where id in (req.requester_id, req.addressee_id)
  order by id for update;

  if public.connection_count(me) >= public.connection_cap(me) then
    raise exception 'cap_reached';
  end if;
  if public.connection_count(req.requester_id) >= public.connection_cap(req.requester_id) then
    raise exception 'other_cap_reached';
  end if;

  update public.connections set status = 'accepted', accepted_at = now()
  where id = request_id;
end;
$$;

-- Removes a connection, or cancels a request you sent.
create function public.remove_connection(connection_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from public.connections
  where id = connection_id and auth.uid() in (requester_id, addressee_id)
$$;

create function public.my_connection_limit() returns table (used int, cap int)
language sql stable security definer set search_path = '' as $$
  select public.connection_count(auth.uid()), public.connection_cap(auth.uid())
$$;

-- Everything on your connections screen in one call. For requests you sent
-- that aren't accepted yet, only the username you typed is returned.
create function public.list_connections()
returns table (
  connection_id bigint,
  other_id uuid,
  username text,
  display_name text,
  status text,
  incoming boolean,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    c.id,
    p.id,
    p.username,
    case when c.status = 'pending' and c.requester_id = auth.uid() then null else p.display_name end,
    c.status,
    c.addressee_id = auth.uid(),
    c.created_at
  from public.connections c
  join public.profiles p
    on p.id = case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end
  where auth.uid() in (c.requester_id, c.addressee_id)
  order by c.created_at desc
$$;

revoke execute on function
  public.connection_cap(uuid),
  public.connection_count(uuid),
  public.send_connection_request(text),
  public.respond_to_connection_request(bigint, boolean),
  public.remove_connection(bigint),
  public.my_connection_limit(),
  public.list_connections()
from public, anon, authenticated;

grant execute on function
  public.send_connection_request(text),
  public.respond_to_connection_request(bigint, boolean),
  public.remove_connection(bigint),
  public.my_connection_limit(),
  public.list_connections()
to authenticated;

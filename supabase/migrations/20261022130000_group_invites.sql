-- Joining a group: invites and the approval queue.
--
-- Any member can invite one of their connections (or only the owner, if the
-- owner sets it so). The invite then waits in the group's queue until the
-- invited person accepts and every current member approves. Then they join,
-- and anyone in the group they weren't connected to yet becomes a
-- connection, which keeps the group all-connected. One "no" from a member,
-- or from the invited person, removes the invite.
--
-- This replaces the owner adding people directly.

drop function public.add_group_member(bigint, uuid);
drop function public.addable_connections(bigint);

alter table public.groups add column invite_policy text not null default 'everyone'
  check (invite_policy in ('everyone', 'owner'));

create table public.group_invites (
  id bigint generated always as identity primary key,
  group_id bigint not null references public.groups (id) on delete cascade,
  invitee_id uuid not null references public.profiles (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  -- Set when the invited person says yes.
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (group_id, invitee_id)
);
create index group_invites_invitee_idx on public.group_invites (invitee_id);

-- Members who have said yes to an invite.
create table public.group_invite_approvals (
  invite_id bigint not null references public.group_invites (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  primary key (invite_id, member_id)
);

alter table public.group_invites enable row level security;
alter table public.group_invite_approvals enable row level security;
revoke all on public.group_invites, public.group_invite_approvals from public, anon, authenticated;

-- Internal: adds the invited person once they've accepted and every current
-- member has approved. Called after anything that could finish an invite.
create function public.complete_group_invite(invite bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  inv public.group_invites;
  newcomer_new_connections int;
begin
  select * into inv from public.group_invites where id = invite;
  if inv.id is null or inv.accepted_at is null then
    return;
  end if;
  -- Locking the group means two invites can't finish at once with a stale
  -- view of who's in it.
  perform 1 from public.groups where id = inv.group_id for update;
  if exists (
    select 1 from public.group_members m
    where m.group_id = inv.group_id
      and not exists (select 1 from public.group_invite_approvals a where a.invite_id = inv.id and a.member_id = m.member_id)
  ) then
    return;
  end if;

  -- Connect the newcomer with every member they aren't connected to yet,
  -- within everyone's connection cap. Lock everyone involved, in a fixed
  -- order, as respond_to_connection_request does.
  perform 1 from public.profiles p
  where p.id = inv.invitee_id or p.id in (select member_id from public.group_members where group_id = inv.group_id)
  order by p.id for update;

  select count(*) into newcomer_new_connections from public.group_members m
  where m.group_id = inv.group_id and not public.is_connected(m.member_id, inv.invitee_id);
  if public.connection_count(inv.invitee_id) + newcomer_new_connections > public.connection_cap(inv.invitee_id)
     or exists (
       select 1 from public.group_members m
       where m.group_id = inv.group_id
         and not public.is_connected(m.member_id, inv.invitee_id)
         and public.connection_count(m.member_id) >= public.connection_cap(m.member_id)
     ) then
    raise exception 'join_cap_reached';
  end if;

  -- A pending request between them becomes the connection.
  update public.connections c set status = 'accepted', accepted_at = now()
  from public.group_members m
  where m.group_id = inv.group_id and c.status = 'pending'
    and least(c.requester_id, c.addressee_id) = least(m.member_id, inv.invitee_id)
    and greatest(c.requester_id, c.addressee_id) = greatest(m.member_id, inv.invitee_id);
  insert into public.connections (requester_id, addressee_id, status, accepted_at)
  select m.member_id, inv.invitee_id, 'accepted', now() from public.group_members m
  where m.group_id = inv.group_id and not public.is_connected(m.member_id, inv.invitee_id);

  insert into public.group_members (group_id, member_id) values (inv.group_id, inv.invitee_id);
  delete from public.group_invites where id = inv.id;
end;
$$;

-- Invite one of your connections. Your own approval is included.
create function public.invite_to_group(group_id bigint, invitee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  grp public.groups;
  invite bigint;
begin
  select * into grp from public.groups g where g.id = invite_to_group.group_id for update;
  if grp.id is null or not public.in_group(grp.id) then
    raise exception 'group_not_found';
  end if;
  if grp.invite_policy = 'owner' and grp.owner_id <> auth.uid() then
    raise exception 'only_owner_invites';
  end if;
  if not public.is_connected(auth.uid(), invitee) then
    raise exception 'not_connected';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = grp.id and m.member_id = invitee) then
    raise exception 'already_in_group';
  end if;
  -- Pending invites count too, so the group can't end up over 30.
  if (select count(*) from public.group_members m where m.group_id = grp.id)
     + (select count(*) from public.group_invites i where i.group_id = grp.id) >= 30 then
    raise exception 'group_full';
  end if;

  insert into public.group_invites (group_id, invitee_id, inviter_id)
  values (grp.id, invitee, auth.uid()) returning id into invite;
  insert into public.group_invite_approvals (invite_id, member_id) values (invite, auth.uid());
exception
  when unique_violation then
    raise exception 'already_invited';
end;
$$;

-- The invited person says yes or no.
create function public.respond_to_group_invite(invite_id bigint, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_invites i where i.id = invite_id and i.invitee_id = auth.uid()) then
    raise exception 'invite_not_found';
  end if;
  if not accept then
    delete from public.group_invites i where i.id = invite_id;
    return;
  end if;
  update public.group_invites i set accepted_at = now() where i.id = invite_id;
  perform public.complete_group_invite(invite_id);
end;
$$;

-- A member approves or turns down an invite in their group's queue. Turning
-- it down (or the inviter cancelling it) removes it.
create function public.review_group_invite(invite_id bigint, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_invites i where i.id = invite_id and public.in_group(i.group_id)) then
    raise exception 'invite_not_found';
  end if;
  if not approve then
    delete from public.group_invites i where i.id = invite_id;
    return;
  end if;
  insert into public.group_invite_approvals (invite_id, member_id) values (invite_id, auth.uid())
  on conflict do nothing;
  perform public.complete_group_invite(invite_id);
end;
$$;

create function public.set_group_invite_policy(group_id bigint, policy text) returns void
language sql security definer set search_path = '' as $$
  update public.groups g set invite_policy = policy
  where g.id = set_group_invite_policy.group_id and g.owner_id = auth.uid()
$$;

-- Someone leaving can be the last thing an invite was waiting on.
create or replace function public.remove_group_member(group_id bigint, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  owner_uid uuid;
  invite bigint;
begin
  select g.owner_id into owner_uid from public.groups g where g.id = group_id;
  if member = owner_uid then
    raise exception 'owner_cannot_leave';
  end if;
  if auth.uid() not in (owner_uid, member) then
    raise exception 'group_not_found';
  end if;
  delete from public.group_members m where m.group_id = remove_group_member.group_id and m.member_id = member;
  for invite in select i.id from public.group_invites i where i.group_id = remove_group_member.group_id loop
    perform public.complete_group_invite(invite);
  end loop;
end;
$$;

-- Removing a connection also takes you out of groups you share (stage 3),
-- and drops invites that would bring the two of you into a group together.
create or replace function public.remove_connection(connection_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  other uuid;
begin
  delete from public.connections c
  where c.id = connection_id and me in (c.requester_id, c.addressee_id)
  returning case when c.requester_id = me then c.addressee_id else c.requester_id end into other;
  if other is null then
    return;
  end if;

  delete from public.group_members m
  using public.groups g
  where g.id = m.group_id
    and exists (select 1 from public.group_members a where a.group_id = g.id and a.member_id = me)
    and exists (select 1 from public.group_members b where b.group_id = g.id and b.member_id = other)
    and m.member_id = case when g.owner_id = me then other else me end;

  delete from public.group_invites i
  where (i.invitee_id = other and exists (select 1 from public.group_members m where m.group_id = i.group_id and m.member_id = me))
     or (i.invitee_id = me and exists (select 1 from public.group_members m where m.group_id = i.group_id and m.member_id = other));
end;
$$;

-- Same as stage 3, plus the invite setting and how many invites in the
-- group are waiting on you.
drop function public.list_groups();
create function public.list_groups()
returns table (
  id bigint,
  name text,
  owner_id uuid,
  owner_name text,
  member_count int,
  invite_policy text,
  to_review int
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.owner_id, o.display_name,
    (select count(*)::int from public.group_members m where m.group_id = g.id),
    g.invite_policy,
    (select count(*)::int from public.group_invites i
     where i.group_id = g.id
       and not exists (select 1 from public.group_invite_approvals a where a.invite_id = i.id and a.member_id = auth.uid()))
  from public.groups g
  join public.profiles o on o.id = g.owner_id
  where public.in_group(g.id)
  order by g.owner_id <> auth.uid(), g.created_at
$$;

-- A group's queue, for its members. waiting_on lists the members who haven't
-- approved yet.
create function public.list_group_invites(group_id bigint)
returns table (
  invite_id bigint,
  username text,
  display_name text,
  inviter_name text,
  accepted boolean,
  approved_by_me boolean,
  waiting_on text[]
)
language sql stable security definer set search_path = '' as $$
  select i.id, p.username, p.display_name, inv.display_name, i.accepted_at is not null,
    exists (select 1 from public.group_invite_approvals a where a.invite_id = i.id and a.member_id = auth.uid()),
    array(
      select mp.display_name from public.group_members m
      join public.profiles mp on mp.id = m.member_id
      where m.group_id = i.group_id
        and not exists (select 1 from public.group_invite_approvals a where a.invite_id = i.id and a.member_id = m.member_id)
      order by m.added_at
    )
  from public.group_invites i
  join public.profiles p on p.id = i.invitee_id
  join public.profiles inv on inv.id = i.inviter_id
  where i.group_id = list_group_invites.group_id and public.in_group(i.group_id)
  order by i.created_at
$$;

-- Invites to groups you're not in yet. You see the group's name, who
-- invited you and how many people are in it, not the members.
create function public.my_group_invites()
returns table (invite_id bigint, group_name text, inviter_name text, member_count int, accepted boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, g.name, inv.display_name,
    (select count(*)::int from public.group_members m where m.group_id = g.id),
    i.accepted_at is not null
  from public.group_invites i
  join public.groups g on g.id = i.group_id
  join public.profiles inv on inv.id = i.inviter_id
  where i.invitee_id = auth.uid()
  order by i.created_at
$$;

-- Your connections you could invite to a group: not in it and not invited.
create function public.invitable_connections(group_id bigint)
returns table (member_id uuid, username text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name
  from public.profiles p
  where public.in_group(invitable_connections.group_id)
    and public.is_connected(p.id, auth.uid())
    and not exists (select 1 from public.group_members m where m.group_id = invitable_connections.group_id and m.member_id = p.id)
    and not exists (select 1 from public.group_invites i where i.group_id = invitable_connections.group_id and i.invitee_id = p.id)
  order by p.display_name
$$;

revoke execute on function
  public.complete_group_invite(bigint),
  public.invite_to_group(bigint, uuid),
  public.respond_to_group_invite(bigint, boolean),
  public.review_group_invite(bigint, boolean),
  public.set_group_invite_policy(bigint, text),
  public.list_groups(),
  public.list_group_invites(bigint),
  public.my_group_invites(),
  public.invitable_connections(bigint)
from public, anon, authenticated;

grant execute on function
  public.invite_to_group(bigint, uuid),
  public.respond_to_group_invite(bigint, boolean),
  public.review_group_invite(bigint, boolean),
  public.set_group_invite_policy(bigint, text),
  public.list_groups(),
  public.list_group_invites(bigint),
  public.my_group_invites(),
  public.invitable_connections(bigint)
to authenticated;

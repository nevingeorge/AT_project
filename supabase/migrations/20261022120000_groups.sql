-- Stage 3: groups.
--
-- A group is up to 30 people who are all connected to each other (see
-- SPEC_UPDATES.md). Its creator owns it and is the only one who can add
-- people, remove people, rename it or delete it; anyone else can leave.
-- Everyone starts with two empty groups, "Close friends" and "Family".
--
-- A post goes either to all of the author's connections or to one group.
-- Group posts are seen by current members who were in the group when the
-- post was made. Clients never touch the group tables directly; everything
-- goes through the functions below.

create table public.groups (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  created_at timestamptz not null default now()
);
create index groups_owner_idx on public.groups (owner_id);

create table public.group_members (
  group_id bigint not null references public.groups (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index group_members_member_idx on public.group_members (member_id);

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
revoke all on public.groups, public.group_members from public, anon, authenticated;

-- Deleting a group deletes the posts made to it, rather than letting them
-- fall back to "all connections".
alter table public.posts add column group_id bigint references public.groups (id) on delete cascade;
create index posts_group_idx on public.posts (group_id) where group_id is not null;
grant insert (group_id) on public.posts to authenticated;

-- Used by the posts policies, so clients can call them. Both only answer
-- questions about the caller.

create function public.in_group(grp bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members where group_id = grp and member_id = auth.uid())
$$;

create function public.can_see_post(author uuid, post_group bigint, posted_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select author = auth.uid() or case
    when post_group is null then public.is_connected(author, auth.uid())
    else exists (
      select 1 from public.group_members m
      where m.group_id = post_group and m.member_id = auth.uid() and m.added_at <= posted_at
    )
  end
$$;

create function public.create_default_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  grp bigint;
  group_name text;
begin
  foreach group_name in array array['Close friends', 'Family'] loop
    insert into public.groups (owner_id, name) values (new.id, group_name) returning id into grp;
    insert into public.group_members (group_id, member_id) values (grp, new.id);
  end loop;
  return new;
end;
$$;

create trigger profiles_default_groups after insert on public.profiles
for each row execute function public.create_default_groups();

-- Existing users get them too.
with g as (
  insert into public.groups (owner_id, name)
  select p.id, n.name from public.profiles p cross join (values ('Close friends'), ('Family')) n (name)
  returning id, owner_id
)
insert into public.group_members (group_id, member_id) select id, owner_id from g;

-- Posts: who can see and make them now depends on the group.

drop policy posts_select on public.posts;
create policy posts_select on public.posts for select to authenticated using (
  public.can_see_post(author_id, group_id, created_at)
);

drop policy posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated with check (
  author_id = (select auth.uid())
  and (image_path is null or image_path like (select auth.uid())::text || '/%')
  and (group_id is null or public.in_group(group_id))
);

-- Same as before, plus the group's name (null for posts to all connections).
drop function public.unseen_posts();
create function public.unseen_posts()
returns table (
  id bigint,
  author_id uuid,
  username text,
  display_name text,
  group_name text,
  prompt text,
  body text,
  image_path text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.author_id, a.username, a.display_name, g.name, p.prompt, p.body, p.image_path, p.created_at
  from public.posts p
  join public.profiles a on a.id = p.author_id
  left join public.groups g on g.id = p.group_id
  where p.author_id <> auth.uid()
    and public.can_see_post(p.author_id, p.group_id, p.created_at)
    and not exists (
      select 1 from public.post_views v where v.post_id = p.id and v.viewer_id = auth.uid()
    )
  order by p.created_at desc
$$;

create or replace function public.mark_posts_seen(post_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.post_views (viewer_id, post_id)
  select auth.uid(), p.id from public.posts p
  where p.id = any (post_ids)
    and p.author_id <> auth.uid()
    and public.can_see_post(p.author_id, p.group_id, p.created_at)
  on conflict do nothing
$$;

-- Removing a connection keeps every group all-connected: in each group you
-- both belong to, you leave, unless it's your group, in which case they do.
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
end;
$$;

-- Client functions. Errors are raised as short codes, like stage 1.

create function public.create_group(group_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  grp bigint;
begin
  insert into public.groups (owner_id, name) values (auth.uid(), trim(group_name)) returning id into grp;
  insert into public.group_members (group_id, member_id) values (grp, auth.uid());
  return grp;
end;
$$;

create function public.rename_group(group_id bigint, group_name text) returns void
language sql security definer set search_path = '' as $$
  update public.groups set name = trim(group_name) where id = group_id and owner_id = auth.uid()
$$;

-- Also deletes the posts made to the group.
create function public.delete_group(group_id bigint) returns void
language sql security definer set search_path = '' as $$
  delete from public.groups where id = group_id and owner_id = auth.uid()
$$;

create function public.add_group_member(group_id bigint, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  grp public.groups;
begin
  -- Locking the group stops two adds at once from going past 30.
  select * into grp from public.groups g where g.id = group_id and g.owner_id = auth.uid() for update;
  if grp.id is null then
    raise exception 'group_not_found';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = grp.id and m.member_id = member) then
    raise exception 'already_in_group';
  end if;
  if (select count(*) from public.group_members m where m.group_id = grp.id) >= 30 then
    raise exception 'group_full';
  end if;

  -- Lock the new member's connections to everyone in the group, so none of
  -- them can be removed until this is done, then check they're all there.
  perform 1 from public.connections c
  join public.group_members m on m.group_id = grp.id
  where c.status = 'accepted'
    and least(c.requester_id, c.addressee_id) = least(member, m.member_id)
    and greatest(c.requester_id, c.addressee_id) = greatest(member, m.member_id)
  for share of c;
  if exists (
    select 1 from public.group_members m
    where m.group_id = grp.id and not public.is_connected(member, m.member_id)
  ) then
    raise exception 'not_connected_to_all';
  end if;

  insert into public.group_members (group_id, member_id) values (grp.id, member);
end;
$$;

-- The owner removes someone, or a member leaves. The owner can't leave
-- their own group; they can delete it instead.
create function public.remove_group_member(group_id bigint, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  owner_uid uuid;
begin
  select g.owner_id into owner_uid from public.groups g where g.id = group_id;
  if member = owner_uid then
    raise exception 'owner_cannot_leave';
  end if;
  if auth.uid() not in (owner_uid, member) then
    raise exception 'group_not_found';
  end if;
  delete from public.group_members m where m.group_id = remove_group_member.group_id and m.member_id = member;
end;
$$;

-- The groups you're in, yours first.
create function public.list_groups()
returns table (id bigint, name text, owner_id uuid, owner_name text, member_count int)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.owner_id, o.display_name,
    (select count(*)::int from public.group_members m where m.group_id = g.id)
  from public.groups g
  join public.profiles o on o.id = g.owner_id
  where public.in_group(g.id)
  order by g.owner_id <> auth.uid(), g.created_at
$$;

-- Members of a group you're in.
create function public.list_group_members(group_id bigint)
returns table (member_id uuid, username text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name
  from public.group_members m
  join public.profiles p on p.id = m.member_id
  where m.group_id = list_group_members.group_id and public.in_group(m.group_id)
  order by m.added_at
$$;

-- For the owner: their connections who are connected to everyone in the
-- group and so can be added.
create function public.addable_connections(group_id bigint)
returns table (member_id uuid, username text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username, p.display_name
  from public.groups g
  join public.profiles p on public.is_connected(p.id, g.owner_id)
  where g.id = addable_connections.group_id
    and g.owner_id = auth.uid()
    and not exists (
      select 1 from public.group_members m
      where m.group_id = g.id and (m.member_id = p.id or not public.is_connected(p.id, m.member_id))
    )
  order by p.display_name
$$;

revoke execute on function
  public.in_group(bigint),
  public.can_see_post(uuid, bigint, timestamptz),
  public.create_default_groups(),
  public.unseen_posts(),
  public.create_group(text),
  public.rename_group(bigint, text),
  public.delete_group(bigint),
  public.add_group_member(bigint, uuid),
  public.remove_group_member(bigint, uuid),
  public.list_groups(),
  public.list_group_members(bigint),
  public.addable_connections(bigint)
from public, anon, authenticated;

grant execute on function
  public.in_group(bigint),
  public.can_see_post(uuid, bigint, timestamptz),
  public.unseen_posts(),
  public.create_group(text),
  public.rename_group(bigint, text),
  public.delete_group(bigint),
  public.add_group_member(bigint, uuid),
  public.remove_group_member(bigint, uuid),
  public.list_groups(),
  public.list_group_members(bigint),
  public.addable_connections(bigint)
to authenticated;

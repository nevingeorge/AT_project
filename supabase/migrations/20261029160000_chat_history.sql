-- How long each chat keeps its messages (spec: 1 day, 1 week, 1 month,
-- 1 year or forever). Forever is the default and is stored as null.
-- Messages older than that are deleted for everyone in the chat.
--
-- In a 1:1 chat either person can change it. In a group only the owner can.

alter table public.groups add column keep_days int check (keep_days in (1, 7, 30, 365));

-- Settings for 1:1 chats, one row per pair (user_a < user_b) that isn't
-- set to forever. Only touched through the functions below.
create table public.direct_chat_settings (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  keep_days int not null check (keep_days in (1, 7, 30, 365)),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
alter table public.direct_chat_settings enable row level security;
revoke all on public.direct_chat_settings from public, anon, authenticated;

-- Deletes messages older than their chat keeps them, in every chat or in
-- just one (other_id or group_id).
create function public.delete_old_messages(other_id uuid default null, group_id bigint default null)
returns void
language sql security definer set search_path = '' as $$
  delete from public.messages m
  using public.direct_chat_settings s
  where m.recipient_id is not null
    and least(m.sender_id, m.recipient_id) = s.user_a
    and greatest(m.sender_id, m.recipient_id) = s.user_b
    and m.created_at < now() - s.keep_days * interval '1 day'
    and (delete_old_messages.other_id is null
         or (s.user_a = least(auth.uid(), delete_old_messages.other_id)
             and s.user_b = greatest(auth.uid(), delete_old_messages.other_id)))
    and delete_old_messages.group_id is null;
  delete from public.messages m
  using public.groups g
  where m.group_id = g.id
    and g.keep_days is not null
    and m.created_at < now() - g.keep_days * interval '1 day'
    and (delete_old_messages.group_id is null or g.id = delete_old_messages.group_id)
    and delete_old_messages.other_id is null;
$$;

-- A chat's setting (null is forever), and whether you can change it.
create function public.chat_history(other_id uuid, group_id bigint)
returns table (keep_days int, can_change boolean)
language sql stable security definer set search_path = '' as $$
  select s.keep_days, true
  from (select 1) one
  left join public.direct_chat_settings s
    on s.user_a = least(auth.uid(), chat_history.other_id) and s.user_b = greatest(auth.uid(), chat_history.other_id)
  where chat_history.group_id is null and public.is_connected(auth.uid(), chat_history.other_id)
  union all
  select g.keep_days, g.owner_id = auth.uid()
  from public.groups g
  where g.id = chat_history.group_id and public.in_group(g.id)
$$;

-- Changes a chat's setting (days null for forever). Shortening it deletes
-- the messages that are now too old right away.
create function public.set_chat_history(other_id uuid, group_id bigint, days int) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if days is not null and days not in (1, 7, 30, 365) then
    raise exception 'invalid_history';
  end if;
  if set_chat_history.group_id is null then
    if not public.is_connected(auth.uid(), set_chat_history.other_id) then
      raise exception 'not_allowed';
    end if;
    if days is null then
      delete from public.direct_chat_settings
      where user_a = least(auth.uid(), set_chat_history.other_id)
        and user_b = greatest(auth.uid(), set_chat_history.other_id);
    else
      insert into public.direct_chat_settings (user_a, user_b, keep_days)
      values (least(auth.uid(), set_chat_history.other_id), greatest(auth.uid(), set_chat_history.other_id), days)
      on conflict (user_a, user_b) do update set keep_days = excluded.keep_days;
    end if;
  else
    update public.groups set keep_days = days where id = set_chat_history.group_id and owner_id = auth.uid();
    if not found then
      raise exception 'not_allowed';
    end if;
  end if;
  perform public.delete_old_messages(set_chat_history.other_id, set_chat_history.group_id);
end;
$$;

revoke execute on function
  public.delete_old_messages(uuid, bigint),
  public.chat_history(uuid, bigint),
  public.set_chat_history(uuid, bigint, int)
from public, anon, authenticated;

grant execute on function
  public.chat_history(uuid, bigint),
  public.set_chat_history(uuid, bigint, int)
to authenticated;

-- Deletes old messages every 15 minutes. pg_cron is part of Supabase; the
-- check skips this in the test database, which doesn't have it.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('delete-old-messages', '*/15 * * * *', 'select public.delete_old_messages()');
  end if;
end;
$$;

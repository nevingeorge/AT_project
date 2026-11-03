-- Stage 4: chat.
--
-- A message goes to one connection (1:1) or to one group. 1:1 messages are
-- seen by the two of you while you're connected. Group messages, like group
-- posts, are seen by current members who were in the group when the message
-- was sent. Messages are text only for now.
--
-- The home screen lists chats with messages you haven't read yet. Reading
-- is tracked per chat as the last message you've read.

create table public.messages (
  id bigint generated always as identity primary key,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid references public.profiles (id) on delete cascade,
  group_id bigint references public.groups (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  check ((recipient_id is null) <> (group_id is null)),
  check (sender_id <> recipient_id)
);
create index messages_direct_idx on public.messages
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id), id) where recipient_id is not null;
create index messages_group_idx on public.messages (group_id, id) where group_id is not null;
create index messages_recipient_idx on public.messages (recipient_id) where recipient_id is not null;

-- The last message you've read in each chat.
create table public.direct_reads (
  reader_id uuid not null references public.profiles (id) on delete cascade,
  other_id uuid not null references public.profiles (id) on delete cascade,
  last_read_id bigint not null,
  primary key (reader_id, other_id)
);
create table public.group_reads (
  reader_id uuid not null references public.profiles (id) on delete cascade,
  group_id bigint not null references public.groups (id) on delete cascade,
  last_read_id bigint not null,
  primary key (reader_id, group_id)
);

alter table public.messages enable row level security;
alter table public.direct_reads enable row level security;
alter table public.group_reads enable row level security;
revoke all on public.messages, public.direct_reads, public.group_reads from public, anon, authenticated;
-- Clients read messages directly so Realtime can deliver new ones (it checks
-- the select policy for each subscriber). The read tables are only touched
-- through the functions below.
grant select on public.messages to authenticated;
grant insert (sender_id, recipient_id, group_id, body) on public.messages to authenticated;
grant delete on public.messages to authenticated;

-- Who can see a message, in one place, like can_see_post().
create function public.can_see_message(sender uuid, recipient uuid, msg_group bigint, sent_at timestamptz)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when msg_group is null then auth.uid() in (sender, recipient) and public.is_connected(sender, recipient)
    else exists (
      select 1 from public.group_members m
      where m.group_id = msg_group and m.member_id = auth.uid() and m.added_at <= sent_at
    )
  end
$$;

-- Whether you can send to a connection or a group.
create function public.can_send_message(recipient uuid, msg_group bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when msg_group is null then public.is_connected(auth.uid(), recipient) else public.in_group(msg_group) end
$$;

create policy messages_select on public.messages for select to authenticated using (
  public.can_see_message(sender_id, recipient_id, group_id, created_at)
);
create policy messages_insert on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid()) and public.can_send_message(recipient_id, group_id)
);
-- You can delete messages you sent.
create policy messages_delete on public.messages for delete to authenticated
  using (sender_id = (select auth.uid()));

-- Lets the app hear about new messages while a chat is open.
alter publication supabase_realtime add table public.messages;

-- One chat: messages with a connection (other_id) or in a group (group_id),
-- oldest first. Pass since to get only messages after that time.
create function public.chat_messages(other_id uuid, group_id bigint, since timestamptz default null)
returns table (id bigint, sender_id uuid, sender_name text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.sender_id, s.display_name, m.body, m.created_at
  from public.messages m
  join public.profiles s on s.id = m.sender_id
  where case
      when chat_messages.group_id is null then
        least(m.sender_id, m.recipient_id) = least(auth.uid(), chat_messages.other_id)
        and greatest(m.sender_id, m.recipient_id) = greatest(auth.uid(), chat_messages.other_id)
      else m.group_id = chat_messages.group_id
    end
    and (since is null or m.created_at >= since)
    and public.can_see_message(m.sender_id, m.recipient_id, m.group_id, m.created_at)
  order by m.id
$$;

-- Marks a chat read up to a message (the newest one on screen).
create function public.mark_chat_read(other_id uuid, group_id bigint, up_to bigint) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if mark_chat_read.group_id is null then
    if not public.is_connected(auth.uid(), mark_chat_read.other_id) then
      return;
    end if;
    insert into public.direct_reads (reader_id, other_id, last_read_id)
    values (auth.uid(), mark_chat_read.other_id, up_to)
    on conflict (reader_id, other_id) do update set last_read_id = greatest(direct_reads.last_read_id, excluded.last_read_id);
  else
    if not public.in_group(mark_chat_read.group_id) then
      return;
    end if;
    insert into public.group_reads (reader_id, group_id, last_read_id)
    values (auth.uid(), mark_chat_read.group_id, up_to)
    on conflict (reader_id, group_id) do update set last_read_id = greatest(group_reads.last_read_id, excluded.last_read_id);
  end if;
end;
$$;

-- Every chat you can have: one per connection and one per group you're in,
-- with when the last message was sent and how many you haven't read.
-- Chats with the newest messages come first.
create function public.list_chats()
returns table (
  other_id uuid,
  group_id bigint,
  name text,
  last_message_at timestamptz,
  unread int
)
language sql stable security definer set search_path = '' as $$
  with chats as (
    select p.id as other_id, null::bigint as group_id, p.display_name as name,
      (select max(m.created_at) from public.messages m
       where least(m.sender_id, m.recipient_id) = least(auth.uid(), p.id)
         and greatest(m.sender_id, m.recipient_id) = greatest(auth.uid(), p.id)) as last_message_at,
      (select count(*)::int from public.messages m
       where m.sender_id = p.id and m.recipient_id = auth.uid()
         and m.id > coalesce((select r.last_read_id from public.direct_reads r
                              where r.reader_id = auth.uid() and r.other_id = p.id), 0)) as unread
    from public.profiles p
    where public.is_connected(p.id, auth.uid())
    union all
    select null, g.id, g.name,
      (select max(m.created_at) from public.messages m
       where m.group_id = g.id and m.created_at >= mine.added_at),
      (select count(*)::int from public.messages m
       where m.group_id = g.id and m.sender_id <> auth.uid() and m.created_at >= mine.added_at
         and m.id > coalesce((select r.last_read_id from public.group_reads r
                              where r.reader_id = auth.uid() and r.group_id = g.id), 0))
    from public.groups g
    join public.group_members mine on mine.group_id = g.id and mine.member_id = auth.uid()
  )
  select * from chats order by last_message_at desc nulls last, name
$$;

revoke execute on function
  public.can_see_message(uuid, uuid, bigint, timestamptz),
  public.can_send_message(uuid, bigint),
  public.chat_messages(uuid, bigint, timestamptz),
  public.mark_chat_read(uuid, bigint, bigint),
  public.list_chats()
from public, anon, authenticated;

grant execute on function
  public.can_see_message(uuid, uuid, bigint, timestamptz),
  public.can_send_message(uuid, bigint),
  public.chat_messages(uuid, bigint, timestamptz),
  public.mark_chat_read(uuid, bigint, bigint),
  public.list_chats()
to authenticated;

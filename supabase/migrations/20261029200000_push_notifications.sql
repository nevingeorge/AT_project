-- Push notifications for new chat messages.
--
-- Each device the app is signed in on registers its Expo push token. When a
-- message is sent, the database asks Expo's push service to notify everyone
-- it was sent to (not the sender). Nothing else sends notifications.
--
-- Notifications say who wrote, never what they wrote, so Expo, Apple and
-- Google don't see message text. Each chat has one notification that a newer
-- message replaces, instead of a growing stack.

-- pg_net makes HTTP requests from the database. They're sent after the
-- transaction commits, so sending a message doesn't wait on Expo.
create extension if not exists pg_net with schema extensions;

create table public.push_tokens (
  token text primary key check (char_length(token) <= 200),
  user_id uuid not null references public.profiles (id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- Only reachable through the functions below.
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from public, anon, authenticated;

-- Registers this device for your notifications. A token belongs to one
-- device, so if someone else was signed in on it before, it becomes yours.
create function public.register_push_token(token text) returns void
language sql security definer set search_path = '' as $$
  insert into public.push_tokens (token, user_id) values (token, auth.uid())
  on conflict on constraint push_tokens_pkey do update set user_id = excluded.user_id, updated_at = now()
$$;

-- Stops notifications to this device, when you sign out.
create function public.unregister_push_token(token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens t where t.token = unregister_push_token.token and t.user_id = auth.uid()
$$;

create function public.notify_new_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sender_name text := (select display_name from public.profiles where id = new.sender_id);
  group_name text := (select name from public.groups where id = new.group_id);
  batch jsonb;
begin
  -- Expo takes up to 100 notifications per request.
  for batch in
    select jsonb_agg(n.note)
    from (
      select (row_number() over () - 1) / 100 as part,
        jsonb_build_object(
          'to', t.token,
          'title', coalesce(group_name, sender_name),
          'body', case when new.group_id is null then 'Sent you a message' else sender_name || ' sent a message' end,
          'sound', 'default',
          'collapseId', coalesce('group-' || new.group_id, 'user-' || new.sender_id),
          'tag', coalesce('group-' || new.group_id, 'user-' || new.sender_id),
          -- What the app needs to open the chat when the notification is tapped.
          'data', case when new.group_id is null
            then jsonb_build_object('user', new.sender_id, 'name', sender_name)
            else jsonb_build_object('group', new.group_id, 'name', group_name) end
        ) as note
      from public.push_tokens t
      where case when new.group_id is null then t.user_id = new.recipient_id
        else t.user_id <> new.sender_id and t.user_id in (
          select m.member_id from public.group_members m where m.group_id = new.group_id) end
    ) n
    group by n.part
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end loop;
  return null;
end;
$$;

create trigger messages_notify after insert on public.messages
  for each row execute function public.notify_new_message();

revoke execute on function
  public.register_push_token(text),
  public.unregister_push_token(text),
  public.notify_new_message()
from public, anon, authenticated;

grant execute on function
  public.register_push_token(text),
  public.unregister_push_token(text)
to authenticated;

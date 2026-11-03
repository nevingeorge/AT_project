-- Photos in chat: a message can have one photo, with or without text.
--
-- Photos live in a private chat-images bucket, one folder per sender, like
-- post photos. You can view a photo if you can see a message that uses it
-- (or it's yours).
--
-- Safe to run again if an earlier run stopped partway.

alter table public.messages add column if not exists image_path text unique;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check
  check (char_length(body) <= 2000 and (body <> '' or image_path is not null));
grant insert (image_path) on public.messages to authenticated;

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated with check (
  sender_id = (select auth.uid())
  and public.can_send_message(recipient_id, group_id)
  and (image_path is null or image_path like (select auth.uid())::text || '/%')
);

-- Same as stage 4, plus the photo.
drop function if exists public.chat_messages(uuid, bigint, timestamptz);
create function public.chat_messages(other_id uuid, group_id bigint, since timestamptz default null)
returns table (id bigint, sender_id uuid, sender_name text, body text, image_path text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.sender_id, s.display_name, m.body, m.image_path, m.created_at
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
revoke execute on function public.chat_messages(uuid, bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.chat_messages(uuid, bigint, timestamptz) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists chat_images_insert on storage.objects;
drop policy if exists chat_images_select on storage.objects;
drop policy if exists chat_images_delete on storage.objects;

create policy chat_images_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);
-- The messages lookup runs with the viewer's own access, so it only finds
-- messages they can see.
create policy chat_images_select on storage.objects for select to authenticated using (
  bucket_id = 'chat-images'
  and ((storage.foldername(name))[1] = (select auth.uid())::text
       or exists (select 1 from public.messages m where m.image_path = objects.name))
);
create policy chat_images_delete on storage.objects for delete to authenticated using (
  bucket_id = 'chat-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);

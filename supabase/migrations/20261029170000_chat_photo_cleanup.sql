-- Deleting a message also deletes its photo, however the message goes: you
-- delete it, the chat history setting expires it, its group is deleted, or
-- an account is deleted.
--
-- Supabase doesn't allow deleting files from SQL (only the row would go,
-- leaving the file behind), so deleted messages queue their photo here and
-- the clean-storage Edge Function deletes the files through the Storage API.

create table public.storage_cleanup (
  id bigint generated always as identity primary key,
  bucket text not null,
  path text not null,
  queued_at timestamptz not null default now()
);
alter table public.storage_cleanup enable row level security;
revoke all on public.storage_cleanup from public, anon, authenticated;

create function public.queue_message_photo_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.storage_cleanup (bucket, path) values ('chat-images', old.image_path);
  return null;
end;
$$;
revoke execute on function public.queue_message_photo_cleanup() from public, anon, authenticated;

create trigger messages_photo_cleanup after delete on public.messages
for each row when (old.image_path is not null) execute function public.queue_message_photo_cleanup();

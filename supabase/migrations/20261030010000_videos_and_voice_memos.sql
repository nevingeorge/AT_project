-- Posts can have a short video or a voice memo. Both live in the private
-- post-media bucket, one folder per author, like post photos.

alter table public.posts
  add column video_path text unique,
  add column audio_path text unique,
  drop constraint posts_not_empty,
  add constraint posts_not_empty check (
    body <> '' or cardinality(image_paths) > 0 or video_path is not null or audio_path is not null
  );
grant insert (video_path, audio_path) on public.posts to authenticated;

drop policy posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated with check (
  author_id = (select auth.uid())
  and not exists (select 1 from unnest(image_paths) path where path not like (select auth.uid())::text || '/%')
  and (video_path is null or video_path like (select auth.uid())::text || '/%')
  and (audio_path is null or audio_path like (select auth.uid())::text || '/%')
  and (group_id is null or public.in_group(group_id))
);

-- 25 MB fits a 60-second 720p video (see SPEC_UPDATES.md).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 26214400, array['video/mp4', 'video/quicktime', 'audio/mp4']);

create policy post_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'post-media' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy post_media_select on storage.objects for select to authenticated using (
  bucket_id = 'post-media'
  and ((storage.foldername(name))[1] = (select auth.uid())::text
       or exists (select 1 from public.posts p where p.video_path = objects.name)
       or exists (select 1 from public.posts p where p.audio_path = objects.name))
);
create policy post_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'post-media' and (storage.foldername(name))[1] = (select auth.uid())::text
);

create or replace function public.queue_post_files_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.storage_cleanup (bucket, path) select 'post-images', unnest(old.image_paths);
  insert into public.storage_cleanup (bucket, path)
  select 'post-media', path from unnest(array[old.video_path, old.audio_path]) path where path is not null;
  return null;
end;
$$;

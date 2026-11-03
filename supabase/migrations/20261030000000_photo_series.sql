-- Posts can have a series of up to 10 photos, each with an optional caption
-- (was one photo). Deleting a post now also deletes its photos, however the
-- post goes (you delete it, its group is deleted, an account is deleted),
-- through the storage_cleanup queue that chat photos use.

-- The longest text in an array, for checks on captions and the like.
create function public.longest(items text[]) returns int
language sql immutable set search_path = '' as $$
  select coalesce(max(char_length(x)), 0) from unnest(items) x
$$;

alter table public.posts
  add column image_paths text[] not null default '{}',
  add column image_captions text[] not null default '{}';
update public.posts set image_paths = array[image_path], image_captions = array[''] where image_path is not null;

drop policy post_images_select on storage.objects;
drop policy posts_insert on public.posts;
-- Also drops the check that a post isn't empty; it's added back below.
alter table public.posts drop column image_path;

alter table public.posts
  add constraint posts_photos check (
    cardinality(image_paths) <= 10
    and cardinality(image_captions) = cardinality(image_paths)
    and public.longest(image_captions) <= 300
  ),
  add constraint posts_not_empty check (body <> '' or cardinality(image_paths) > 0);
create index posts_image_paths_idx on public.posts using gin (image_paths);
grant insert (image_paths, image_captions) on public.posts to authenticated;

create policy posts_insert on public.posts for insert to authenticated with check (
  author_id = (select auth.uid())
  and not exists (select 1 from unnest(image_paths) path where path not like (select auth.uid())::text || '/%')
  and (group_id is null or public.in_group(group_id))
);

create policy post_images_select on storage.objects for select to authenticated using (
  bucket_id = 'post-images'
  and ((storage.foldername(name))[1] = (select auth.uid())::text
       or exists (select 1 from public.posts p where p.image_paths @> array[objects.name]))
);

-- Returns each post as JSON (every column, plus who posted it and the
-- group's name), so new kinds of posts don't need this function changed.
drop function public.unseen_posts();
create function public.unseen_posts() returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object('username', a.username, 'display_name', a.display_name, 'group_name', g.name)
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

create function public.queue_post_files_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.storage_cleanup (bucket, path) select 'post-images', unnest(old.image_paths);
  return null;
end;
$$;

create trigger posts_files_cleanup after delete on public.posts
for each row execute function public.queue_post_files_cleanup();

revoke execute on function public.unseen_posts(), public.queue_post_files_cleanup() from public, anon, authenticated;
grant execute on function public.unseen_posts() to authenticated;

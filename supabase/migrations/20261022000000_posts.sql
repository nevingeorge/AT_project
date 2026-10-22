-- Stage 2: posts.
--
-- A post goes to all of the author's connections (groups come later). The
-- home screen shows each person only the posts they haven't seen yet; once
-- seen, a post isn't shown there again.

create table public.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- The prompt the author answered, if any (e.g. "What's on your mind?").
  prompt text check (char_length(prompt) <= 200),
  body text not null default '' check (char_length(body) <= 2000),
  -- Path in the post-images bucket: "<author_id>/<file>".
  image_path text unique,
  created_at timestamptz not null default now(),
  check (body <> '' or image_path is not null)
);
create index posts_author_idx on public.posts (author_id, created_at desc);

create table public.post_views (
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  post_id bigint not null references public.posts (id) on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (viewer_id, post_id)
);
create index post_views_post_idx on public.post_views (post_id);

alter table public.posts enable row level security;
alter table public.post_views enable row level security;

revoke all on public.posts, public.post_views from public, anon, authenticated;
grant select on public.posts to authenticated;
grant insert (author_id, prompt, body, image_path) on public.posts to authenticated;
grant delete on public.posts to authenticated;
-- post_views is only touched through the functions below.

create function public.is_connected(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.connections c
    where c.status = 'accepted'
      and least(c.requester_id, c.addressee_id) = least(a, b)
      and greatest(c.requester_id, c.addressee_id) = greatest(a, b)
  )
$$;

-- You see your own posts and your current connections' posts. Removing a
-- connection hides their posts again.
create policy posts_select on public.posts for select to authenticated using (
  author_id = (select auth.uid())
  or exists (
    select 1 from public.connections c
    where c.status = 'accepted'
      and ((c.requester_id = (select auth.uid()) and c.addressee_id = posts.author_id)
        or (c.addressee_id = (select auth.uid()) and c.requester_id = posts.author_id))
  )
);
create policy posts_insert on public.posts for insert to authenticated with check (
  author_id = (select auth.uid())
  and (image_path is null or image_path like (select auth.uid())::text || '/%')
);
create policy posts_delete on public.posts for delete to authenticated
  using (author_id = (select auth.uid()));

-- Your connections' posts you haven't seen yet, newest first.
create function public.unseen_posts()
returns table (
  id bigint,
  author_id uuid,
  username text,
  display_name text,
  prompt text,
  body text,
  image_path text,
  created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.author_id, a.username, a.display_name, p.prompt, p.body, p.image_path, p.created_at
  from public.posts p
  join public.profiles a on a.id = p.author_id
  where p.author_id <> auth.uid()
    and public.is_connected(p.author_id, auth.uid())
    and not exists (
      select 1 from public.post_views v where v.post_id = p.id and v.viewer_id = auth.uid()
    )
  order by p.created_at desc
$$;

-- Records that you've seen these posts. Posts you can't see are ignored.
create function public.mark_posts_seen(post_ids bigint[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.post_views (viewer_id, post_id)
  select auth.uid(), p.id from public.posts p
  where p.id = any (post_ids)
    and p.author_id <> auth.uid()
    and public.is_connected(p.author_id, auth.uid())
  on conflict do nothing
$$;

revoke execute on function
  public.is_connected(uuid, uuid),
  public.unseen_posts(),
  public.mark_posts_seen(bigint[])
from public, anon, authenticated;

grant execute on function
  public.unseen_posts(),
  public.mark_posts_seen(bigint[])
to authenticated;

-- Post images live in a private bucket, one folder per author. You can
-- upload to and delete from your own folder, and view an image if you can
-- see a post that uses it (or it's yours).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-images', 'post-images', false, 5242880, array['image/jpeg']);

create policy post_images_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'post-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy post_images_select on storage.objects for select to authenticated using (
  bucket_id = 'post-images'
  and ((storage.foldername(name))[1] = (select auth.uid())::text
       or exists (select 1 from public.posts p where p.image_path = objects.name))
);
create policy post_images_delete on storage.objects for delete to authenticated using (
  bucket_id = 'post-images' and (storage.foldername(name))[1] = (select auth.uid())::text
);

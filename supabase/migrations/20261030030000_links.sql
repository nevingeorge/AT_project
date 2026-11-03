-- Posts can share a link (a web address), with or without words.

alter table public.posts
  add column link_url text check (link_url ~ '^https?://\S+$' and char_length(link_url) <= 2000),
  drop constraint posts_not_empty,
  add constraint posts_not_empty check (
    body <> '' or cardinality(image_paths) > 0 or video_path is not null or audio_path is not null
    or drawing is not null or link_url is not null
  );
grant insert (link_url) on public.posts to authenticated;

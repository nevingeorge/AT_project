-- Posts can be a drawing, stored as its strokes rather than as an image:
-- a JSON array of {"c": color, "w": width, "d": SVG path} on a 1000x1000
-- canvas. That's a few kilobytes, so it needs no storage bucket.

alter table public.posts
  add column drawing jsonb check (
    jsonb_typeof(drawing) = 'array' and jsonb_array_length(drawing) > 0 and octet_length(drawing::text) <= 200000
  ),
  drop constraint posts_not_empty,
  add constraint posts_not_empty check (
    body <> '' or cardinality(image_paths) > 0 or video_path is not null or audio_path is not null
    or drawing is not null
  );
grant insert (drawing) on public.posts to authenticated;

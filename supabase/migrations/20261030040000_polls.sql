-- Posts can be a poll: the body is the question, with 2 to 6 options.
-- Anyone who can see the post can vote once (and change their vote). The
-- counts are shown to the author and to people who have voted; nobody sees
-- who voted for what.

alter table public.posts
  add column poll_options text[],
  add constraint posts_poll check (
    poll_options is null or (
      cardinality(poll_options) between 2 and 6
      and public.longest(poll_options) <= 100
      and array_position(poll_options, '') is null
      and body <> ''
    )
  );
grant insert (poll_options) on public.posts to authenticated;

create table public.poll_votes (
  post_id bigint not null references public.posts (id) on delete cascade,
  voter_id uuid not null references public.profiles (id) on delete cascade,
  -- Index into the post's poll_options, from 0.
  choice smallint not null,
  primary key (post_id, voter_id)
);
alter table public.poll_votes enable row level security;
revoke all on public.poll_votes from public, anon, authenticated;

-- The counts for each option (only if you posted it or voted), and your
-- vote. No rows if you can't see the poll.
create function public.poll_results(poll bigint) returns table (counts int[], my_choice int)
language sql stable security definer set search_path = '' as $$
  with me as (
    select v.choice from public.poll_votes v where v.post_id = poll and v.voter_id = auth.uid()
  )
  select
    case when p.author_id = auth.uid() or exists (select 1 from me) then (
      select array_agg((select count(*) from public.poll_votes v where v.post_id = poll and v.choice = i - 1)::int order by i)
      from generate_subscripts(p.poll_options, 1) i
    ) end,
    (select choice from me)
  from public.posts p
  where p.id = poll and p.poll_options is not null and public.can_see_post(p.author_id, p.group_id, p.created_at)
$$;

create function public.vote_in_poll(poll bigint, choice int) returns table (counts int[], my_choice int)
language plpgsql security definer set search_path = '' as $$
declare
  options text[];
begin
  select p.poll_options into options from public.posts p
  where p.id = poll and public.can_see_post(p.author_id, p.group_id, p.created_at);
  if options is null then raise exception 'poll_not_found'; end if;
  if choice < 0 or choice >= cardinality(options) then raise exception 'poll_not_found'; end if;
  insert into public.poll_votes (post_id, voter_id, choice) values (poll, auth.uid(), choice)
  on conflict (post_id, voter_id) do update set choice = excluded.choice;
  return query select * from public.poll_results(poll);
end;
$$;

revoke execute on function public.poll_results(bigint), public.vote_in_poll(bigint, int) from public, anon, authenticated;
grant execute on function public.poll_results(bigint), public.vote_in_poll(bigint, int) to authenticated;

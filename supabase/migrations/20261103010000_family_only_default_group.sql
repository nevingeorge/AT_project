-- New accounts start with one group, "Family". Groups people already have,
-- including their "Close friends", stay as they are.

create or replace function public.create_default_groups() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  grp bigint;
begin
  insert into public.groups (owner_id, name) values (new.id, 'Family') returning id into grp;
  insert into public.group_members (group_id, member_id) values (grp, new.id);
  return new;
end;
$$;

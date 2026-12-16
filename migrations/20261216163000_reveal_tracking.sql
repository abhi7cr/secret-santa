-- reveal tracking
--
-- Admin can see who has opened their giftee (a "revealed" flag on the
-- member card) — useful before a re-shuffle, to know who to warn.
-- It records only that they looked, never who they got. A new shuffle
-- resets the flag for everyone.

alter table public.members add column revealed_at timestamptz;

drop function public.get_members(text, text);
create or replace function public.get_members(p_group text, p_token text)
returns table (name text, gift_ideas text, couple text,
               assigned boolean, revealed boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  return query
    select m.name, m.gift_ideas, m.couple,
           (m.giftee is not null),
           (m.revealed_at is not null)
    from public.members m
    where m.group_name = p_group
    order by m.created_at;
end;
$$;

create or replace function public.get_my_giftee(
  p_group text,
  p_token text,
  p_name text,
  p_member_token text
) returns table (giftee text, gift_ideas text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups g
    where g.name = p_group and g.share_token = p_token
  ) then
    raise exception 'invalid link';
  end if;
  if not exists (
    select 1 from public.members m
    where m.group_name = p_group and m.name = p_name
      and m.member_token = public.token_hash(p_member_token)
  ) then
    raise exception 'invalid personal link';
  end if;
  update public.members m
  set revealed_at = coalesce(m.revealed_at, now())
  where m.group_name = p_group and m.name = p_name
    and m.giftee is not null;
  return query
    select m.giftee, g.gift_ideas
    from public.members m
    left join public.members g
      on g.group_name = m.group_name and g.name = m.giftee
    where m.group_name = p_group and m.name = p_name;
end;
$$;

create or replace function public.assign_giftees(
  p_group text,
  p_token text,
  p_assignments jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups g
    where g.name = p_group
      and g.admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members m
  set giftee = a->>'giftee', revealed_at = null
  from jsonb_array_elements(p_assignments) a
  where m.group_name = p_group and m.name = a->>'name';
end;
$$;

grant execute on function public.get_members(text, text) to anon;

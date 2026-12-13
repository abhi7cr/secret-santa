-- admin cannot see results
--
-- The admin should not see who got whom — only that a valid shuffle
-- happened. get_members() no longer returns giftee at all (just an
-- "assigned" flag), and a member's giftee is fetched through
-- get_my_giftee(), which requires the share token specifically: the
-- admin token is not accepted there. If the admin is also playing,
-- they reveal through their own personal link like everyone else.

drop function public.get_members(text, text);

create or replace function public.get_members(p_group text, p_token text)
returns table (name text, gift_ideas text, couple text, assigned boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  return query
    select m.name, m.gift_ideas, m.couple, (m.giftee is not null)
    from public.members m
    where m.group_name = p_group
    order by m.created_at;
end;
$$;

create or replace function public.get_my_giftee(
  p_group text,
  p_token text,
  p_name text
) returns table (giftee text, gift_ideas text)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Share token only: the admin token deliberately does not work here.
  if not exists (
    select 1 from public.groups
    where name = p_group and share_token = p_token
  ) then
    raise exception 'invalid link';
  end if;
  return query
    select m.giftee, g.gift_ideas
    from public.members m
    left join public.members g
      on g.group_name = m.group_name and g.name = m.giftee
    where m.group_name = p_group and m.name = p_name;
end;
$$;

grant execute on function public.get_members(text, text) to anon;
grant execute on function public.get_my_giftee(text, text, text) to anon;

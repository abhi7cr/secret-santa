-- member token
--
-- Each member gets a unique personal link:
--   #group/<share-token>/<name>/<member-token>
-- Revealing a giftee and editing a description require the member
-- token, so another group member can't just change the name in the
-- URL and peek. If someone loses their link, the admin can fetch it
-- (admin_member_token) or reissue a fresh one (reissue_member_token,
-- which kills the old link).

alter table public.members add column member_token text;

update public.members
set member_token = replace(gen_random_uuid()::text, '-', '')
where member_token is null;

alter table public.members alter column member_token set not null;

drop function public.register_member(text, text, text, text);
create or replace function public.register_member(
  p_group text,
  p_token text,
  p_name text,
  p_gift_ideas text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  perform public.check_link(p_group, p_token);
  insert into public.members (group_name, name, gift_ideas, couple, member_token)
  values (p_group, p_name, coalesce(p_gift_ideas, ''), '', v_token);
  return v_token;
end;
$$;

drop function public.get_my_giftee(text, text, text);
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
    select 1 from public.groups
    where name = p_group and share_token = p_token
  ) then
    raise exception 'invalid link';
  end if;
  if not exists (
    select 1 from public.members
    where group_name = p_group and name = p_name
      and member_token = p_member_token
  ) then
    raise exception 'invalid personal link';
  end if;
  return query
    select m.giftee, g.gift_ideas
    from public.members m
    left join public.members g
      on g.group_name = m.group_name and g.name = m.giftee
    where m.group_name = p_group and m.name = p_name;
end;
$$;

drop function public.update_gift_ideas(text, text, text, text);
create or replace function public.update_gift_ideas(
  p_group text,
  p_token text,
  p_name text,
  p_gift_ideas text,
  p_member_token text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  update public.members
  set gift_ideas = coalesce(p_gift_ideas, '')
  where group_name = p_group and name = p_name
    and member_token = p_member_token;
  if not found then
    raise exception 'invalid personal link';
  end if;
end;
$$;

-- Returns both tokens the admin needs to rebuild a personal link.
create or replace function public.admin_member_token(
  p_group text,
  p_token text,
  p_name text
) returns table (share_token text, member_token text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and admin_token = p_token
  ) then
    raise exception 'invalid admin token';
  end if;
  return query
    select g.share_token, m.member_token
    from public.groups g
    join public.members m on m.group_name = g.name
    where g.name = p_group and m.name = p_name;
  if not found then
    raise exception 'no such member';
  end if;
end;
$$;

create or replace function public.reissue_member_token(
  p_group text,
  p_token text,
  p_name text
) returns table (share_token text, member_token text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and admin_token = p_token
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members set member_token = v_token
  where group_name = p_group and name = p_name;
  if not found then
    raise exception 'no such member';
  end if;
  return query
    select g.share_token, v_token from public.groups g where g.name = p_group;
end;
$$;

grant execute on function public.register_member(text, text, text, text) to anon;
grant execute on function public.get_my_giftee(text, text, text, text) to anon;
grant execute on function public.update_gift_ideas(text, text, text, text, text) to anon;
grant execute on function public.admin_member_token(text, text, text) to anon;
grant execute on function public.reissue_member_token(text, text, text) to anon;

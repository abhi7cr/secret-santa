-- share token
--
-- Group and personal links now carry an unguessable share token:
--   #group/<share-token>          register
--   #group/<share-token>/<name>   reveal
-- Knowing the group name alone is no longer enough. All member reads
-- and writes move behind security-definer functions that verify the
-- share token (or the admin token) server-side; direct anon access to
-- members/groups is revoked. The admin link (#group/admin/<token>)
-- is unchanged.

alter table public.groups add column share_token text;

update public.groups
set share_token = md5(random()::text || clock_timestamp()::text || name)
where share_token is null;

alter table public.groups alter column share_token set not null;

grant insert (share_token) on public.groups to anon;
revoke select (name, created_at) on public.groups from anon;

revoke select (group_name, name, gift_ideas, couple, giftee, created_at)
  on public.members from anon;
revoke insert (group_name, name, gift_ideas, couple)
  on public.members from anon;
revoke update (gift_ideas) on public.members from anon;

create or replace function public.check_link(p_group text, p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group
      and (share_token = p_token or admin_token = p_token)
  ) then
    raise exception 'invalid link';
  end if;
end;
$$;

create or replace function public.get_members(p_group text, p_token text)
returns table (name text, gift_ideas text, couple text, giftee text)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  return query
    select m.name, m.gift_ideas, m.couple, m.giftee
    from public.members m
    where m.group_name = p_group
    order by m.created_at;
end;
$$;

create or replace function public.register_member(
  p_group text,
  p_token text,
  p_name text,
  p_gift_ideas text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  insert into public.members (group_name, name, gift_ideas, couple)
  values (p_group, p_name, coalesce(p_gift_ideas, ''), '');
end;
$$;

create or replace function public.update_gift_ideas(
  p_group text,
  p_token text,
  p_name text,
  p_gift_ideas text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.check_link(p_group, p_token);
  update public.members
  set gift_ideas = coalesce(p_gift_ideas, '')
  where group_name = p_group and name = p_name;
  if not found then
    raise exception 'no such member';
  end if;
end;
$$;

grant execute on function public.get_members(text, text) to anon;
grant execute on function public.register_member(text, text, text, text) to anon;
grant execute on function public.update_gift_ideas(text, text, text, text) to anon;

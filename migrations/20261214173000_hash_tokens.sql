-- hash tokens
--
-- Admin and member tokens are now stored as SHA-256 hashes, like
-- passwords: a database leak no longer hands out working links.
-- Existing tokens are hashed in place, so every link already shared
-- keeps working. The share (registration) token stays plaintext —
-- the admin view needs to show the group link again, and it only
-- grants registration.
--
-- Consequences:
--   * admin_member_token() is gone: nobody, admin included, can read
--     a member's existing personal link back. Reissue still works
--     (fresh token, old link dies).
--   * Group creation moves to create_group(), which generates the
--     tokens server-side and stores only the admin hash. Direct anon
--     inserts into groups are revoked.

create or replace function public.token_hash(p_token text)
returns text
language sql
immutable
as $$ select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') $$;

update public.groups set admin_token = public.token_hash(admin_token);
update public.members set member_token = public.token_hash(member_token);

create or replace function public.create_group(p_name text)
returns table (admin_token text, share_token text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin text := replace(gen_random_uuid()::text, '-', '');
  v_share text := replace(gen_random_uuid()::text, '-', '');
begin
  insert into public.groups (name, admin_token, share_token)
  values (p_name, public.token_hash(v_admin), v_share);
  return query select v_admin, v_share;
end;
$$;

revoke insert (name, admin_token, share_token) on public.groups from anon;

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
      and (share_token = p_token
           or admin_token = public.token_hash(p_token))
  ) then
    raise exception 'invalid link';
  end if;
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
    select 1 from public.groups
    where name = p_group and admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members m
  set giftee = a->>'giftee'
  from jsonb_array_elements(p_assignments) a
  where m.group_name = p_group and m.name = a->>'name';
end;
$$;

create or replace function public.set_couple(
  p_group text,
  p_token text,
  p_member text,
  p_couple text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members
  set couple = coalesce(p_couple, '')
  where group_name = p_group and name = p_member;
  if not found then
    raise exception 'no such member';
  end if;
end;
$$;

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
  values (p_group, p_name, coalesce(p_gift_ideas, ''), '',
          public.token_hash(v_token));
  return v_token;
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
    select 1 from public.groups
    where name = p_group and share_token = p_token
  ) then
    raise exception 'invalid link';
  end if;
  if not exists (
    select 1 from public.members
    where group_name = p_group and name = p_name
      and member_token = public.token_hash(p_member_token)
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
    and member_token = public.token_hash(p_member_token);
  if not found then
    raise exception 'invalid personal link';
  end if;
end;
$$;

drop function public.admin_member_token(text, text, text);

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
    where name = p_group and admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members set member_token = public.token_hash(v_token)
  where group_name = p_group and name = p_name;
  if not found then
    raise exception 'no such member';
  end if;
  return query
    select g.share_token, v_token from public.groups g where g.name = p_group;
end;
$$;

create or replace function public.delete_group(p_group text, p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  delete from public.members where group_name = p_group;
  delete from public.groups where name = p_group;
end;
$$;

create or replace function public.admin_share_token(p_group text, p_token text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share text;
begin
  select share_token into v_share from public.groups
  where name = p_group and admin_token = public.token_hash(p_token);
  if v_share is null then
    raise exception 'invalid admin token';
  end if;
  return v_share;
end;
$$;

create or replace function public.delete_member(
  p_group text,
  p_token text,
  p_name text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  delete from public.members
  where group_name = p_group and name = p_name;
  if not found then
    raise exception 'no such member';
  end if;
end;
$$;

grant execute on function public.create_group(text) to anon;

-- admin delete member
--
-- Admin can remove a member entry (duplicate registration, someone
-- dropped out). If a shuffle already happened, the admin should
-- re-shuffle afterwards — the UI says so.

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
    where name = p_group and admin_token = p_token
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

grant execute on function public.delete_member(text, text, text) to anon;

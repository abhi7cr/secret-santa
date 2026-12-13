-- admin sets couples
--
-- Couples are declared by the group admin (who knows them), not by
-- members. Writing a couple goes through set_couple(), which verifies
-- the admin token server-side like assign_giftees() does, so holding
-- the member link isn't enough to change exclusions. The anon update
-- grant on couple from the previous migration is revoked.

revoke update (couple) on public.members from anon;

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
    where name = p_group and admin_token = p_token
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

grant execute on function public.set_couple(text, text, text, text) to anon;

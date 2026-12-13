-- delete group
--
-- One-off: remove the Adi-Christmas-2026 group at the owner's request
-- (members first, the foreign key has no cascade).
-- Plus a delete_group() function so any admin can delete their own
-- group with their admin token in future.

delete from public.members where group_name = 'Adi-Christmas-2026';
delete from public.groups where name = 'Adi-Christmas-2026';

create or replace function public.delete_group(p_group text, p_token text)
returns void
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
  delete from public.members where group_name = p_group;
  delete from public.groups where name = p_group;
end;
$$;

grant execute on function public.delete_group(text, text) to anon;

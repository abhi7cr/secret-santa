-- admin share link
--
-- Let the admin view show the member (registration) link again, so it
-- can be re-shared without digging up the original message.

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
  where name = p_group and admin_token = p_token;
  if v_share is null then
    raise exception 'invalid admin token';
  end if;
  return v_share;
end;
$$;

grant execute on function public.admin_share_token(text, text) to anon;

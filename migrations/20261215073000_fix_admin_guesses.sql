-- fix admin_guesses ambiguity
--
-- RETURNS TABLE (..., name text, ...) made the unqualified `name` in
-- the groups lookup ambiguous with the OUT parameter. Qualify it.

create or replace function public.admin_guesses(
  p_group text,
  p_token text
) returns table (state text, submitted int, total int,
                 name text, guess text, santa text, correct boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
begin
  select g.guess_state into v_state from public.groups g
  where g.name = p_group and g.admin_token = public.token_hash(p_token);
  if v_state is null then
    raise exception 'invalid admin token';
  end if;
  if v_state <> 'revealed' then
    return query
      select v_state,
             count(m.guess)::int,
             count(*)::int,
             null::text, null::text, null::text, null::boolean
      from public.members m
      where m.group_name = p_group;
  else
    return query
      select v_state,
             count(m.guess) over ()::int,
             count(*) over ()::int,
             m.name,
             m.guess,
             s.name,
             m.guess is not null and m.guess = s.name
      from public.members m
      left join public.members s
        on s.group_name = m.group_name and s.giftee = m.name
      where m.group_name = p_group
      order by (m.guess is not null and m.guess = s.name) desc, m.name;
  end if;
end;
$$;

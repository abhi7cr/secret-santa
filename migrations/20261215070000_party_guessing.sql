-- party-day guessing
--
-- At the party, the admin opens guessing: everyone submits who they
-- think their Santa was, simultaneously, so circle reveals can't
-- eliminate candidates. Then the admin reveals: each member sees
-- their guess vs their actual Santa, and the admin gets a scoreboard.
-- Until reveal, nobody — admin included — can read guesses or Santas
-- through these functions.

alter table public.groups
  add column guess_state text not null default 'closed'
  check (guess_state in ('closed', 'open', 'revealed'));
alter table public.members add column guess text;

create or replace function public.set_guess_state(
  p_group text,
  p_token text,
  p_state text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_state not in ('closed', 'open', 'revealed') then
    raise exception 'invalid state';
  end if;
  update public.groups set guess_state = p_state
  where name = p_group and admin_token = public.token_hash(p_token);
  if not found then
    raise exception 'invalid admin token';
  end if;
end;
$$;

create or replace function public.submit_guess(
  p_group text,
  p_token text,
  p_name text,
  p_member_token text,
  p_guess text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups
    where name = p_group and share_token = p_token
      and guess_state = 'open'
  ) then
    raise exception 'guessing is not open';
  end if;
  if p_guess = p_name or not exists (
    select 1 from public.members
    where group_name = p_group and name = p_guess
  ) then
    raise exception 'invalid guess';
  end if;
  update public.members set guess = p_guess
  where group_name = p_group and name = p_name
    and member_token = public.token_hash(p_member_token);
  if not found then
    raise exception 'invalid personal link';
  end if;
end;
$$;

-- Personal view: state + own guess always; Santa only after reveal.
create or replace function public.get_my_guess(
  p_group text,
  p_token text,
  p_name text,
  p_member_token text
) returns table (state text, guess text, santa text, correct boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
begin
  select guess_state into v_state from public.groups
  where name = p_group and share_token = p_token;
  if v_state is null then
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
    select v_state,
           m.guess,
           case when v_state = 'revealed' then s.name end,
           case when v_state = 'revealed'
                then m.guess is not null and m.guess = s.name end
    from public.members m
    left join public.members s
      on s.group_name = m.group_name and s.giftee = m.name
    where m.group_name = p_group and m.name = p_name;
end;
$$;

-- Admin view: counts before reveal (guesses stay hidden, admin plays
-- too), full scoreboard after reveal.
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
  select guess_state into v_state from public.groups
  where name = p_group and admin_token = public.token_hash(p_token);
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

grant execute on function public.set_guess_state(text, text, text) to anon;
grant execute on function public.submit_guess(text, text, text, text, text) to anon;
grant execute on function public.get_my_guess(text, text, text, text) to anon;
grant execute on function public.admin_guesses(text, text) to anon;

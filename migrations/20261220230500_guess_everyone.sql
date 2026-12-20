-- guess-everyone mode
--
-- Party guessing v2: instead of only guessing their own Santa, each
-- member guesses EVERY member's Santa ("Who is X's Santa?" for all X,
-- including themselves). One point per correct guess; after Reveal
-- Santas a leaderboard ranks everyone, so there is a clear winner
-- (ties share the rank). Guesses are editable while guessing is open
-- and lock when the admin closes guessing, exactly like v1.
--
-- The v1 single guess (members.guess) is kept in sync with the
-- guess-about-yourself row so the old RPCs and counts keep working.
-- Until reveal, nobody — admin included — can read anyone's guesses
-- or Santas through these functions; only submission counts leak.

create table public.guesses (
  group_name text not null,
  guesser text not null,
  about text not null,
  guessed_santa text not null,
  primary key (group_name, guesser, about),
  foreign key (group_name, guesser)
    references public.members (group_name, name) on delete cascade,
  foreign key (group_name, about)
    references public.members (group_name, name) on delete cascade,
  foreign key (group_name, guessed_santa)
    references public.members (group_name, name) on delete cascade,
  check (guessed_santa <> about)
);

-- No direct anon access at all: RLS on, no policies, no grants.
-- Everything goes through the security-definer RPCs below.
alter table public.guesses enable row level security;
revoke all on public.guesses from anon;

-- Save a member's full set of guesses at once. p_guesses is a JSON
-- array of {"about": ..., "santa": ...}; partial sets are allowed
-- (unanswered rows simply score 0). Replaces any previous set.
create or replace function public.submit_guesses(
  p_group text,
  p_token text,
  p_name text,
  p_member_token text,
  p_guesses jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.groups g
    where g.name = p_group and g.share_token = p_token
      and g.guess_state = 'open'
  ) then
    raise exception 'guessing is not open';
  end if;
  if not exists (
    select 1 from public.members m
    where m.group_name = p_group and m.name = p_name
      and m.member_token = public.token_hash(p_member_token)
  ) then
    raise exception 'invalid personal link';
  end if;
  if p_guesses is null or jsonb_typeof(p_guesses) <> 'array' then
    raise exception 'invalid guesses';
  end if;
  -- Every row must name real members, and nobody is their own Santa.
  if exists (
    select 1 from jsonb_array_elements(p_guesses) e
    where e->>'about' is null or e->>'santa' is null
       or e->>'about' = e->>'santa'
       or not exists (
         select 1 from public.members m
         where m.group_name = p_group and m.name = e->>'about')
       or not exists (
         select 1 from public.members m
         where m.group_name = p_group and m.name = e->>'santa')
  ) then
    raise exception 'invalid guess';
  end if;

  delete from public.guesses
  where group_name = p_group and guesser = p_name;
  insert into public.guesses (group_name, guesser, about, guessed_santa)
  select p_group, p_name, e->>'about', e->>'santa'
  from jsonb_array_elements(p_guesses) e
  on conflict (group_name, guesser, about)
    do update set guessed_santa = excluded.guessed_santa;

  -- Keep the v1 single-guess column in sync (own-Santa row).
  update public.members m
  set guess = (
    select g.guessed_santa from public.guesses g
    where g.group_name = p_group and g.guesser = p_name
      and g.about = p_name)
  where m.group_name = p_group and m.name = p_name;
end;
$$;

-- Personal view: one row per member (the "about" list), with my saved
-- guess; actual Santas and correctness only after reveal.
create or replace function public.get_my_guesses(
  p_group text,
  p_token text,
  p_name text,
  p_member_token text
) returns table (state text, about text, guessed_santa text,
                 actual_santa text, correct boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
begin
  select g.guess_state into v_state from public.groups g
  where g.name = p_group and g.share_token = p_token;
  if v_state is null then
    raise exception 'invalid link';
  end if;
  if not exists (
    select 1 from public.members m
    where m.group_name = p_group and m.name = p_name
      and m.member_token = public.token_hash(p_member_token)
  ) then
    raise exception 'invalid personal link';
  end if;
  return query
    select v_state,
           a.name,
           gu.guessed_santa,
           case when v_state = 'revealed' then s.name end,
           case when v_state = 'revealed'
                then gu.guessed_santa is not null
                     and gu.guessed_santa = s.name end
    from public.members a
    left join public.guesses gu
      on gu.group_name = a.group_name and gu.guesser = p_name
     and gu.about = a.name
    left join public.members s
      on s.group_name = a.group_name and s.giftee = a.name
    where a.group_name = p_group
    order by a.created_at;
end;
$$;

-- Leaderboard for admin and members. p_token may be the share token
-- (member view) or the admin token. Before reveal only submission
-- flags are visible; scores appear after reveal, ranked high first.
create or replace function public.guess_leaderboard(
  p_group text,
  p_token text
) returns table (state text, name text, submitted boolean,
                 answered int, score int, total int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state text;
begin
  select g.guess_state into v_state from public.groups g
  where g.name = p_group
    and (g.share_token = p_token
         or g.admin_token = public.token_hash(p_token));
  if v_state is null then
    raise exception 'invalid link';
  end if;
  return query
    select v_state,
           m.name,
           exists (
             select 1 from public.guesses gu
             where gu.group_name = p_group and gu.guesser = m.name),
           (select count(*)::int from public.guesses gu
            where gu.group_name = p_group and gu.guesser = m.name),
           case when v_state = 'revealed' then (
             select count(*)::int
             from public.guesses gu
             join public.members s
               on s.group_name = gu.group_name
              and s.giftee = gu.about
              and s.name = gu.guessed_santa
             where gu.group_name = p_group and gu.guesser = m.name)
           end,
           (select count(*)::int from public.members t
            where t.group_name = p_group)
    from public.members m
    where m.group_name = p_group
    order by
      case when v_state = 'revealed' then (
        select count(*)
        from public.guesses gu
        join public.members s
          on s.group_name = gu.group_name
         and s.giftee = gu.about
         and s.name = gu.guessed_santa
        where gu.group_name = p_group and gu.guesser = m.name)
      end desc nulls last,
      m.name;
end;
$$;

-- Admin counts now reflect guess-everyone submissions (a member counts
-- as submitted once they have saved any guesses); the revealed
-- scoreboard rows keep the v1 own-Santa detail.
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
  v_submitted int;
begin
  select g.guess_state into v_state from public.groups g
  where g.name = p_group and g.admin_token = public.token_hash(p_token);
  if v_state is null then
    raise exception 'invalid admin token';
  end if;
  select count(distinct gu.guesser)::int into v_submitted
  from public.guesses gu
  where gu.group_name = p_group;
  if v_state <> 'revealed' then
    return query
      select v_state,
             v_submitted,
             count(*)::int,
             null::text, null::text, null::text, null::boolean
      from public.members m
      where m.group_name = p_group;
  else
    return query
      select v_state,
             v_submitted,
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

-- A re-shuffle invalidates all guesses: clear them and close guessing
-- so stale guesses can't score against new assignments.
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
    select 1 from public.groups g
    where g.name = p_group
      and g.admin_token = public.token_hash(p_token)
  ) then
    raise exception 'invalid admin token';
  end if;
  update public.members m
  set giftee = a->>'giftee', revealed_at = null, guess = null
  from jsonb_array_elements(p_assignments) a
  where m.group_name = p_group and m.name = a->>'name';
  delete from public.guesses where group_name = p_group;
  update public.groups set guess_state = 'closed'
  where name = p_group;
end;
$$;

grant execute on function public.submit_guesses(text, text, text, text, jsonb) to anon;
grant execute on function public.get_my_guesses(text, text, text, text) to anon;
grant execute on function public.guess_leaderboard(text, text) to anon;

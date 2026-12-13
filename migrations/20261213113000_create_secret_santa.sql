-- create secret santa groups + members
--
-- Port of the Firebase app (secretsanta-58467): a group has members, each
-- member registers with gift ideas and an optional couple to exclude, the
-- group creator shuffles (assigns giftees), and each member reveals their
-- giftee from their personal link. No sign-in: visitors use the anon role
-- (publishable key only), same trust model as the original.
--
-- The one hard gate is the shuffle. The creator gets a secret admin token
-- at group creation; anon cannot read it (column grant below) and cannot
-- write members.giftee directly (column grant below). Giftees are written
-- only through public.assign_giftees(), a security-definer function that
-- checks the token first.

create table public.groups (
  name text primary key,
  admin_token text not null,
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_name text not null references public.groups (name),
  name text not null,
  gift_ideas text not null default '',
  couple text not null default '',
  giftee text,
  created_at timestamptz not null default now(),
  unique (group_name, name)
);

alter table public.groups enable row level security;
alter table public.members enable row level security;

-- Anon visitors check whether a group exists and create new groups.
-- admin_token is write-only for anon: it goes in at creation and is never
-- readable back through the API.
create policy "groups_select_anon" on public.groups
  for select to anon using (true);
create policy "groups_insert_anon" on public.groups
  for insert to anon with check (true);
grant select (name, created_at) on public.groups to anon;
grant insert (name, admin_token) on public.groups to anon;

-- Anon visitors read the member list (the reveal page needs giftee +
-- gift ideas, as in the original), register themselves, and update their
-- own gift ideas. giftee is not in the insert/update column grants, so
-- assignments can't be written directly.
create policy "members_select_anon" on public.members
  for select to anon using (true);
create policy "members_insert_anon" on public.members
  for insert to anon with check (true);
create policy "members_update_anon" on public.members
  for update to anon using (true) with check (true);
grant select (group_name, name, gift_ideas, couple, giftee, created_at)
  on public.members to anon;
grant insert (group_name, name, gift_ideas, couple) on public.members to anon;
grant update (gift_ideas) on public.members to anon;

-- Creator-only shuffle: verify the admin token, then write all giftee
-- assignments in one call. p_assignments is a JSON array of
-- {"name": ..., "giftee": ...}. Security definer so it can write giftee
-- even though anon has no direct grant on that column.
create function public.assign_giftees(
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
    where name = p_group and admin_token = p_token
  ) then
    raise exception 'invalid admin token';
  end if;

  update public.members m
  set giftee = a ->> 'giftee'
  from jsonb_array_elements(p_assignments) as a
  where m.group_name = p_group
    and m.name = a ->> 'name';
end;
$$;

grant execute on function public.assign_giftees(text, text, jsonb) to anon;

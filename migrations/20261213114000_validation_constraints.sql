-- validation constraints
--
-- Server-side backstop for the client validation in public/validate.js:
-- even a direct API call can't create empty/overlong names, names that
-- break hash links (/ or #), or overlong gift ideas. Uniqueness (group
-- already exists, member already exists) is already enforced by the
-- primary key on groups.name and unique (group_name, name) on members.

alter table public.groups
  add constraint groups_name_valid check (
    length(btrim(name)) between 1 and 50
    and name not like '%/%'
    and name not like '%#%'
  );

alter table public.members
  add constraint members_name_valid check (
    length(btrim(name)) between 1 and 50
    and name not like '%/%'
    and name not like '%#%'
  ),
  add constraint members_couple_valid check (length(couple) <= 50),
  add constraint members_gift_ideas_valid check (length(gift_ideas) <= 500);

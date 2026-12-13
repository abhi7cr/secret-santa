-- editable couple
--
-- Members can fix their couple declaration from their personal link
-- (e.g. they forgot it at registration), same as gift ideas. giftee
-- stays non-writable by anon; only assign_giftees() writes it.

grant update (couple) on public.members to anon;

# Secret Santa — Amplify Gen 3 port

Port of the Firebase app at https://secretsanta-58467.web.app/
(`index.html` + `index.js` + `styles.css`, Firestore `groups` collection)
to Amplify Gen 3: static page in `public/`, Postgres backend, vendored
SDK (`public/amplifygen3.js`, same bundle as groove-room), backend
config injected at build by `scripts/inject-backend-config.js`.

No sign-in. Visitors use the anon role (publishable key only); Postgres
RLS + column grants in `migrations/` limit what that key can do.

## Links (hash routing, same as the original)

- `#group` — register as a member (name, gift ideas, couple to exclude)
- `#group/member-name` — reveal your giftee, update your gift ideas
- `#group/admin/<token>` — creator only: member list + Shuffle button

Creating a group shows two links: the member link to share, and the
admin link to keep. The admin token is generated in the browser, stored
in `groups.admin_token`, and is write-only through the API (anon has no
select grant on that column).

## Creator-only shuffle

Anon cannot write `members.giftee` directly (no column grant). The
Shuffle button computes assignments in the browser (backtracking
derangement with couple exclusion — the original greedy shuffle could
dead-end) and writes them through `public.assign_giftees()`, a
security-definer Postgres function that verifies the admin token
server-side before updating.

## Schema

`migrations/20261213113000_create_secret_santa.sql`:

- `groups(name pk, admin_token, created_at)`
- `members(id, group_name fk, name, gift_ideas, couple, giftee,
  created_at, unique(group_name, name))`

Existing Firestore groups were intentionally not migrated (fresh start,
Dec 13 2026).

## Deploy

Connect this repo in Amplify (same account as groove-room); pushes to
main auto-deploy. `amplify.jsonc` declares no auth — the Postgres
backend is provisioned from the `migrations/` folder.

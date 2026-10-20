# AT Project

A non-addictive social app for close friends and family. See `CLAUDE.md` for what's in the repo and `Alternative_Tech_Project.pdf` for the spec.

The app is React Native with Expo (in `src/`), backed by Supabase (Postgres and auth, schema in `supabase/migrations/`).

## Stage 1: what works

- Sign up and sign in with email and a one-time code (no passwords, no phone numbers yet).
- Create and edit a private profile: name, username, short bio.
- Add people by their exact username, an invite link sent through the share sheet, or a QR code. Accept or decline requests, remove connections.
- Connection caps: 250 for adults, 150 for verified under-18 users, enforced by the database.

## Run it

### 1. Set up Supabase (once)

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in `supabase/migrations/` in name order.
3. In **Authentication > Email Templates**, edit both **Confirm signup** and **Magic Link** so the email shows the code instead of (or as well as) a link, e.g. `Your code is {{ .Token }}`.
4. Before friends start testing, set up custom SMTP in **Authentication > Emails** (for example with Resend). Supabase's built-in sender only allows a few emails an hour.

### 2. Run the app

```sh
cp .env.example .env   # then fill in the project URL and publishable key
                       # from Project Settings > API Keys
npm install
npx expo start
```

Scan the QR code with the Expo Go app on your phone.

### Mark someone as a verified under-18 user

There's no in-app age verification yet. After checking someone's age, run this in the SQL Editor:

```sql
update public.profiles set is_verified_minor = true where username = 'their_username';
```

## Checks

```sh
npm test            # database tests (in-memory Postgres, no setup needed)
npm run typecheck
npx expo lint
```

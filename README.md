# AT Project

A non-addictive social app for close friends and family. See `CLAUDE.md` for what's in the repo and `Alternative_Tech_Project.pdf` for the spec.

The app is React Native with Expo (in `src/`), backed by Supabase (Postgres and auth, schema in `supabase/migrations/`).

## What works

- Sign up with an email and password, confirmed with a one-time code sent by email. Sign in with your password, or with a code if you forget it, then change it on your profile (no phone numbers yet).
- Create and edit a private profile: name, username, short bio.
- Add people by their exact username, an invite link sent through the share sheet, or a QR code. Accept or decline requests, remove connections.
- Age check after sign-up: the phone's age range from Apple or Google, or a date of birth when the phone has none. Under-13s can't continue. Under-18 mode has a 150 connection cap (adults 250, enforced by the database) and its own prompts, and lifts at 18.
- The home screen: create a post (answer a prompt or write freely), see your connections' posts you haven't seen yet, then "Nothing else to see here!". A post can be writing with up to 10 captioned photos, a short video, a voice memo, a drawing, a link or a poll.
- See and delete your own posts from your profile.
- Groups of up to 30 people who are all connected to each other. Everyone starts with "Family". Any member can invite a connection, who joins once they say yes and every member approves. Post to one group instead of all your connections.
- Chat: text and photo messages with any connection, and a group chat for each group. Home shows chats with new messages; chats show the last month, with older messages a tap away.

## Run it

### 1. Set up Supabase (once)

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in `supabase/migrations/` in name order. When a new migration is added, run just that one. They also create the private storage buckets (`post-images`, `post-media`, `chat-images`).
3. Set up custom SMTP in **Authentication > Emails > SMTP Settings**. Supabase won't let you edit email templates without it, and its built-in sender only allows a few emails an hour. With Resend: host `smtp.resend.com`, port `465`, username `resend`, password a Resend API key. Until you verify a domain in Resend, use sender `onboarding@resend.dev`, which only delivers to your own Resend account email.
4. In **Authentication > Email Templates**, edit both **Confirm signup** and **Magic Link** so the email shows the code, e.g. `Your code is {{ .Token }}`. Keep **Confirm email** on (in **Sign In / Providers > Email**) so new accounts get a code.
5. In **Authentication > Sign In / Providers > Email**, set **Minimum password length** to 8 and **Password requirements** to lowercase, uppercase letters, digits and symbols (the app's hints assume both). Turn **Require current password when updating** off: someone who forgot their password signs in with a code and sets a new one without the old one. **Secure password change** can stay on; the app then asks people to sign in again with a code if their session is over a day old.
6. Deploy the Edge Function that deletes the files of deleted posts and chat messages: install the [Supabase CLI](https://supabase.com/docs/guides/cli), run `supabase login`, then `supabase functions deploy clean-storage --no-verify-jwt --project-ref <your project ref>`. Then in **Integrations > Cron**, add a job that runs every 15 minutes (`*/15 * * * *`), type **Supabase Edge Function**, function `clean-storage`. Supabase doesn't let SQL delete files, so deleted posts and messages queue their files in `storage_cleanup` and this function deletes them. It only ever deletes files already queued, so it's safe for it to skip the sign-in check.

### 2. Run the app

Use Node 26 (see `.nvmrc`); 22 and 24 also work. Expo SDK 58 doesn't support Node 25, which reached end of life in June 2026.

```sh
cp .env.example .env   # then fill in the project URL and publishable key
                       # from Project Settings > API Keys
npm install
npx expo start
```

After pulling changes, run `npm install`. If they add native packages (stage 2 added the photo picker; video and voice memo posts added `expo-video` and `expo-audio`; the age check added `expo-age-range`), also rebuild with `npx expo run:ios` (or `--device` for your phone) before `expo start`.

Press **i** to open it in the iPhone simulator (needs Xcode with the iOS platform installed). The App Store version of Expo Go lags behind the latest SDK, so it can't run this project.

### On your own iPhone (free, no Apple Developer membership)

1. `brew install cocoapods`, and add your Apple ID in **Xcode > Settings > Accounts**.
2. Plug the iPhone into the Mac and tap **Trust**. On the phone, turn on **Settings > Privacy & Security > Developer Mode** (it restarts).
3. Run `npx expo run:ios --device` and pick your iPhone. If it complains about signing, open `ios/*.xcworkspace` in Xcode, select the app target, and under **Signing & Capabilities** pick your Personal Team, then run the command again.
4. On the phone, trust yourself as a developer in **Settings > General > VPN & Device Management**. If the app is killed as soon as it opens (SIGKILL), this step or signing is usually the cause.

The phone needs to be on the same Wi-Fi as the Mac while `expo start` runs. Apps signed with a free Apple ID stop opening after 7 days; run step 3 again to refresh. After pulling changes that add native modules or permissions, run `npx expo prebuild -p ios` first, because `expo run:ios` won't update an existing `ios/` folder. Prebuild can recreate the folder, so you may have to pick your Personal Team again. Friends will need TestFlight, which needs the paid Apple Developer Program.

### Age check on iOS

The phone's age range on iOS needs an entitlement that only paid Apple Developer Program accounts get, and a build that asks for it won't sign with a free account. So it's off by default, and iOS asks for a date of birth instead. With a paid account, build with `IOS_AGE_RANGE=1 npx expo run:ios --device` (see `app.config.ts`). Android uses Google Play Age Signals where Google offers it.

### Set someone's under-18 mode by hand

The age check sets it, but an admin can still override it in the SQL Editor. To put someone in under-18 mode:

```sql
update public.profiles set is_verified_minor = true, birth_date = null where username = 'their_username';
```

To make someone redo the age check (for example after a typo in their date of birth), set `age_checked_at = null`.

## Checks

```sh
npm test            # database tests (in-memory Postgres, no setup needed)
npm run typecheck
npx expo lint
```

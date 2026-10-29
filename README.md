# AT Project

A non-addictive social app for close friends and family. See `CLAUDE.md` for what's in the repo and `Alternative_Tech_Project.pdf` for the spec.

The app is React Native with Expo (in `src/`), backed by Supabase (Postgres and auth, schema in `supabase/migrations/`).

## What works

- Sign up with email and a one-time code. Sign in with a password you set on your profile, or with a code (no phone numbers yet).
- Create and edit a private profile: name, username, short bio.
- Add people by their exact username, an invite link sent through the share sheet, or a QR code. Accept or decline requests, remove connections.
- Connection caps: 250 for adults, 150 for verified under-18 users, enforced by the database.
- The home screen: create a post (answer a prompt or write freely, optionally with a photo), see your connections' posts you haven't seen yet, then "Nothing else to see here!".
- See and delete your own posts from your profile.
- Groups of up to 30 people who are all connected to each other. Everyone starts with "Close friends" and "Family". Any member can invite a connection, who joins once they say yes and every member approves. Post to one group instead of all your connections.
- Chat: text messages with any connection, and a group chat for each group. Home shows chats with new messages; chats show the last month, with older messages a tap away.
- Push notifications for new messages (who wrote, not what they wrote). Needs the one-time setup below.

## Run it

### 1. Set up Supabase (once)

1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in `supabase/migrations/` in name order. When a new migration is added, run just that one. It also creates the private `post-images` storage bucket.
3. Set up custom SMTP in **Authentication > Emails > SMTP Settings**. Supabase won't let you edit email templates without it, and its built-in sender only allows a few emails an hour. With Resend: host `smtp.resend.com`, port `465`, username `resend`, password a Resend API key. Until you verify a domain in Resend, use sender `onboarding@resend.dev`, which only delivers to your own Resend account email.
4. In **Authentication > Email Templates**, edit both **Confirm signup** and **Magic Link** so the email shows the code, e.g. `Your code is {{ .Token }}`.
5. In **Authentication > Sign In / Providers > Email**, set **Minimum password length** to 8 and **Password requirements** to lowercase, uppercase letters, digits and symbols (the app's hints assume both). Turn **Require current password when updating** off: someone who forgot their password signs in with a code and sets a new one without the old one. **Secure password change** can stay on; the app then asks people to sign in again with a code if their session is over a day old.

### 2. Run the app

Use Node 26 (see `.nvmrc`); 22 and 24 also work. Expo SDK 58 doesn't support Node 25, which reached end of life in June 2026.

```sh
cp .env.example .env   # then fill in the project URL and publishable key
                       # from Project Settings > API Keys
npm install
npx expo start
```

After pulling changes, run `npm install`. If they add native packages (stage 2 added the photo picker), also rebuild with `npx expo run:ios` (or `--device` for your phone) before `expo start`.

Press **i** to open it in the iPhone simulator (needs Xcode with the iOS platform installed). The App Store version of Expo Go lags behind the latest SDK, so it can't run this project.

### On your own iPhone (free, no Apple Developer membership)

1. `brew install cocoapods`, and add your Apple ID in **Xcode > Settings > Accounts**.
2. Plug the iPhone into the Mac and tap **Trust**. On the phone, turn on **Settings > Privacy & Security > Developer Mode** (it restarts).
3. Run `npx expo run:ios --device` and pick your iPhone. If it complains about signing, open `ios/*.xcworkspace` in Xcode, select the app target, and under **Signing & Capabilities** pick your Personal Team, then run the command again.
4. On the phone, trust yourself as a developer in **Settings > General > VPN & Device Management**.

The phone needs to be on the same Wi-Fi as the Mac while `expo start` runs. Apps signed with a free Apple ID stop opening after 7 days; run step 3 again to refresh. Push notifications need the paid program (see below). Friends will need TestFlight, which needs the paid Apple Developer Program.

### Push notifications (once)

Notifications go through Expo's push service, which passes them to Apple and Google. The migration `20261029200000_push_notifications.sql` sets up the database side (it turns on Supabase's `pg_net` extension). Without the steps below the app works, just without notifications.

1. Make a free account at [expo.dev](https://expo.dev). Run `npx eas-cli login`, then `npx eas-cli init`. That adds `extra.eas.projectId` to `app.json`; commit it.
2. iPhone: join the [Apple Developer Program](https://developer.apple.com/programs/enroll/) ($99 a year). Apps signed with a free Apple ID (Personal Team) can't receive push, and Xcode won't sign this app with one now that it includes push support.
3. Run `npx eas-cli credentials`, pick iOS, sign in with your Apple ID, and choose to set up a push key (APNs key). Expo stores it and uses it to send to your app.
4. Rebuild: `npx expo prebuild --clean`, then `npx expo run:ios --device`. In Xcode's **Signing & Capabilities**, pick your paid team instead of the Personal Team.
5. Open the app, allow notifications, and send yourself a message from another account.

Android needs Firebase credentials too ([Expo's guide](https://docs.expo.dev/push-notifications/fcm-credentials/)); skip it until someone tests on Android.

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

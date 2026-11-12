# CLAUDE.md

Guide for agents working in this repo. Read this first.

## What this project is

A non-addictive social app for close friends and family: an "Alternative Tech" replacement for Instagram, Facebook and Snapchat (not for iMessage or WhatsApp). The app's name is still undecided.

Core rules from the spec:
- At most 250 connections per adult, 150 per verified under-18 user (see `SPEC_UPDATES.md`). Groups of up to 30 (default: family).
- Profiles are private only.
- No algorithm, feed, infinite scroll, streaks, likes-chasing or ads. A post you've seen isn't shown again; once everything is seen, show "Nothing else to see here!".
- One home screen: create a post at the top, then new 1:1 messages, new group messages, add connection/group, older messages, and About.
- Many post types and prompts that encourage people to create.
- Privacy goal: "as secure as Signal" (end-to-end encryption).
- Under-18 mode. Nonprofit/PBC framing.
- UI: retro default theme, light background, fun fonts, rounded corners. It must not look like Instagram.

## The spec

- `Alternative_Tech_Project.pdf` is the gold-standard spec. It gets updated, so re-read it when unsure.
- `project_overview.md` is a lossy Markdown copy of the PDF (no images or link URLs). Use it when that's easier, but check the PDF for anything that depends on images or links.
- The info pages (About, Societal issues, Statistics) and the spec's prose must stay in Nevin's own voice. Don't rewrite, polish or AI-write that text unless asked.
- `SPEC_UPDATES.md` records decisions made after the PDF (platform, v1 scope, encryption, caps and more). It overrides the PDF until the PDF is updated.

## What's in the repo

Built so far: stage 1 (email and password sign-up confirmed with an emailed code, password sign-in, code sign-in for a forgotten password, profiles, connection requests with the caps by username, invite link or QR code), stage 2 (the home screen, posts with prompts, seen tracking, "Your posts" with delete; posts can be writing with up to 10 captioned photos, a short video, a voice memo, a drawing, a link or a poll), stage 3 (groups, posting to a group), stage 4 (1:1 and group chat with text and photos, and a per-chat setting for how long messages are kept) and the info pages (About, Societal issues, Statistics and Headlines).

| Path | What it is |
|---|---|
| `Alternative_Tech_Project.pdf` | The spec (source of truth) |
| `project_overview.md` | Markdown copy of the spec |
| `SPEC_UPDATES.md` | Decisions that override the spec |
| `CHANGES.md` | Change log; update it after every set of changes (see below) |
| `README.md` | How to set up Supabase and run the app and checks |
| `src/app/` | Expo Router screens. Every file is a route; `_layout.tsx` files are navigators. `(app)/` holds the signed-in screens. |
| `src/lib/` | Supabase client (`supabase.ts`), session and own-profile state (`session.tsx`), error-code messages (`errors.ts`), add-me links (`invite.ts`), photo upload and signed links for private buckets (`images.ts`), post kinds, prompts, limits and post files (`posts.ts`), the `Group` type (`groups.ts`), chat types and `openChat` (`chats.ts`) |
| `src/lib/markdown.ts` | The small Markdown subset (headings, bullets, `[links](https://...)`) the info pages are written in |
| `src/content/` | Text of the info pages (About, Societal issues, Statistics), copied from the spec. Nevin's writing: edit only when he asks. |
| `src/components/` | Shared UI (`ui.tsx`, including `Chip`), the profile form, `PostCard` and what it shows (`PostMedia.tsx` video and voice memo players, `Drawing.tsx`, `Poll.tsx`), `VoiceRecorder`, and `InfoText` (renders an info page) |
| `src/theme.ts` | The retro theme: colors, fonts (Shrikhand for titles, Nunito for text, loaded with `useFonts` in the root layout), corner radius, border width, the hard offset `shadow` and the shared stack header options. Take styles from here or `components/ui.tsx` instead of writing colors or `fontWeight` in screens: custom fonts need `fontFamily: fonts.bold` etc., because `fontWeight` doesn't pick a weight of a loaded font on Android. |
| `supabase/migrations/` | Database schema, row-level security and functions. Apply in name order. |
| `supabase/functions/` | Edge Functions (Deno), deployed with the Supabase CLI. Excluded from the app's typecheck and lint. |
| `tests/db/` | Database tests: run the migrations in PGlite (in-memory Postgres) on top of a stub of Supabase's `auth` and `storage` schemas and roles |
| `Signal/` | Local-only reference code, gitignored (see below) |

### App and backend

- Expo SDK 58, React Native, TypeScript, Expo Router. Expo changes a lot between SDKs: check the docs for the installed version (https://docs.expo.dev/llms.txt) rather than relying on memory, and add packages with `npx expo install`. Expo's iOS modules ship as prebuilt binaries tied to a specific `expo-modules-core`, so upgrading one module alone can crash the app at launch (dyld "Symbol not found"): update them together with `npx expo install expo@latest` and `npx expo install --fix`. `ios/` is generated and gitignored; `npx expo prebuild -p ios` updates it, and may recreate it and rewrite the `ios`/`android` scripts in `package.json` (revert those).
- Supabase handles auth and Postgres. Env vars: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`).
- Security lives in the database, not the app. Clients may only write their own profile. Connection changes go through `security definer` functions (`send_connection_request`, `respond_to_connection_request`, `remove_connection`) that enforce the caps. Supabase grants everything on new public tables to clients by default, so every new table must revoke and grant back explicitly and enable RLS.
- Groups: up to 30 people, all connected to each other; everyone gets "Family" on sign-up. The `groups` and `group_members` tables have no client grants at all: everything goes through functions (`create_group`, `invite_to_group`, `review_group_invite`, `respond_to_group_invite`, `remove_group_member`, `list_groups`, ...). Joining: any member (or only the owner, per `groups.invite_policy`) invites a connection into `group_invites`; `complete_group_invite()` adds them once they've accepted and every current member has a row in `group_invite_approvals`, connecting them with any members they weren't connected to. Only the owner removes people, renames or deletes. `remove_connection` also takes one person out of every group the pair shares and drops invites between them, so the all-connected rule always holds.
- A post goes to all of the author's current connections, or to one group (`posts.group_id`). Who can see a post is decided in one place, `can_see_post()`: group posts are seen by current members who joined before the post was made. The home screen calls `unseen_posts()`; the app calls `mark_posts_seen()` once a post has been half on screen for a second, and seen posts aren't shown on home again. `unseen_posts()` returns each post as JSON (every `posts` column plus author and group name), so adding a column needs no change there. A post has a body and at most one kind of attachment, chosen in the app: `image_paths`/`image_captions` (up to 10 photos), `video_path` or `audio_path` (in the private `post-media` bucket), `drawing` (JSON strokes, no file), `link_url`, or `poll_options` (votes in `poll_votes`, read and cast only through `poll_results()` / `vote_in_poll()`). Photos are in the private `post-images` bucket. Files live under `<user id>/`, are readable by the author and by anyone who can see a post using them, and are shown through signed links. Deleting a post by any route queues its files in `storage_cleanup` via a trigger (see Chat below). Each migration that adds a post kind redefines the `posts_not_empty` check.
- Chat: `messages` has either `recipient_id` (1:1) or `group_id`. Who can see one is decided by `can_see_message()`: 1:1 messages by the pair while connected, group messages by members who joined before it was sent (like group posts). Clients insert and delete their own messages directly (RLS, via `can_send_message()`) and read a chat through `chat_messages()`. `messages` is in the `supabase_realtime` publication, so an open chat subscribes to inserts; Realtime applies the select policy per subscriber. A message can have one photo (`image_path`), stored in the private `chat-images` bucket under `<user id>/` and readable by anyone who can see the message. Deleting a message by any route (the sender, the history setting, a group or account being deleted) queues its photo in `storage_cleanup` via a trigger; the `supabase/functions/clean-storage` Edge Function, run by Supabase Cron, deletes the queued files through the Storage API (SQL can't delete storage files). Read state is `direct_reads` / `group_reads` (last read message id), set by `mark_chat_read()`; `list_chats()` returns every chat with its unread count for home and the Messages screen.
- Chat history: each chat keeps messages for 1, 7, 30 or 365 days, or forever (null). Stored in `groups.keep_days` and `direct_chat_settings` (one row per pair, no client grants). `chat_history()` reads it, `set_chat_history()` changes it (either person in a 1:1, the owner in a group) and deletes now-too-old messages. `delete_old_messages()` runs every 15 minutes from pg_cron (scheduled in the migration; skipped in the PGlite tests, which have no pg_cron).
- Under-18 mode: after making a profile, the `age` screen gets the phone's age range (`src/lib/age.ts`, `expo-age-range`: Apple Declared Age Range, Google Play Age Signals) and sends it to `record_age_range()`; if the phone has none, the person types a date of birth once (`record_birth_date()`). The app also re-sends the range on each start. Under 13 is refused (`too_young`). `is_under_18()` decides the mode from the hidden `profiles.is_verified_minor` (also settable by an admin) and `birth_date` (so it lifts at 18); it sets the 150 cap via `connection_cap()`. The app reads its own status from `my_age_status()` into `profile.under_18` / `profile.age_known`, and `promptsFor()` in `posts.ts` picks the under-18 prompts. On iOS the entitlement is only added with `IOS_AGE_RANGE=1` (`app.config.ts`), since free Apple accounts can't sign it.
- Database functions raise short error codes (`cap_reached`, ...); `src/lib/errors.ts` maps them to user-facing text.
- Checks: `npm test`, `npm run typecheck`, `npx expo lint`.

### `Signal/` (reference only)

Unmodified clones of Signal's open-source repos, kept for reference while designing the app's security and messaging. It's in `.gitignore`, so it only exists on Nevin's machine and is not part of this codebase.

- `Signal-Android`, `Signal-iOS`, `Signal-Desktop`: the client apps
- `Signal-Server`: the server (Java). Some files may be unreadable because iCloud has offloaded them.
- `libsignal`: the core crypto library (Rust, with Java/Swift/Node bindings)

Don't edit these clones, and don't search the whole folder without excluding `Signal/` (it's ~23,000 files and ~6 GB). Signal's code is AGPLv3, so copying any of it into this project makes the project AGPLv3 too. Flag that before reusing code.

## How to work here

- Think before coding: state assumptions, surface tradeoffs, and ask when something is unclear.
- Keep it simple: the minimum code that solves the problem, nothing speculative.
- Push back when a request seems wrong or conflicts with the spec.
- Write tests for significant changes, only for parts that could reasonably break.
- After each set of changes, add a row to `CHANGES.md` with the date and time (Pacific), a short summary, and optionally why.
- Keep this file current. Anything Nevin decides that differs from the spec goes in `SPEC_UPDATES.md`.
- Make clean commits that are easy to revert, once tested.
- Web-search anything that may be out of date (package versions, platform rules) instead of relying on memory.
- A migration merged to `main` isn't live until Nevin runs it in Supabase's SQL Editor. Say so whenever a change adds one.
- Anything that needs the paid Apple Developer Program waits until Nevin enrolls. Free Apple ID signing breaks on entitlements like `aps-environment`, so PR #9 (push notifications, branch `claude/project-thread-wm2ssp`) stays unmerged until then. After enrolling, build with `IOS_AGE_RANGE=1` and test the iOS age check on a real iPhone.

## Local setup

- The clone lives at `~/Developer/AT_project`. Don't put it under `~/Desktop` or `~/Documents`: iCloud sync broke `node_modules` there.
- Node and CocoaPods come from Homebrew (`/opt/homebrew/bin`). Shells that don't load the profile need that on `PATH`.
- Auth email goes through Resend SMTP, sender `noreply@mail.atprojectdev.com` (domain `atprojectdev.com`, DNS on Cloudflare).

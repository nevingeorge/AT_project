# Changes

| Date/time (PT) | Summary | Why |
|---|---|---|
| 2026-10-20 11:25 | Added CLAUDE.md summarizing the project, spec files, repo layout, the local-only `Signal/` reference clones and working rules. Started this change log. | Give agents one place to learn what's in the codebase. |
| 2026-10-20 12:00 | Filled in `SPEC_UPDATES.md` with the decisions from the spec review: connection caps (250 adult, 150 under 18), group, video, sign-up, and v1 build choices. | Records Nevin's answers to the spec review questions so the build follows them. |
| 2026-10-20 12:00 | Removed `.DS_Store` from the repo. | macOS metadata file, already gitignored. |
| 2026-10-20 12:10 | Updated CLAUDE.md: connection caps and the now-answered open questions point to `SPEC_UPDATES.md`. | CLAUDE.md still said 150 and "open questions". |
| 2026-10-20 13:57 | Stage 1 of the app: Expo (SDK 58) project with email one-time-code sign-in, profile setup and editing, and connection requests (add by username, accept, decline, remove). | First testable slice, as agreed in the stage 1 plan. |
| 2026-10-20 13:57 | Supabase schema (`supabase/migrations/`): profiles, connections, row-level security, and functions that enforce the 250 / 150 caps, including when two accepts race. | Caps and privacy are enforced by the database so a modified app can't bypass them. |
| 2026-10-20 13:57 | Database tests (`tests/db/`) running the migrations in an in-memory Postgres: caps, request rules, profile privacy, and what clients may not do. | The cap and privacy rules are the parts most likely to break silently. |
| 2026-10-20 13:57 | README setup guide; CLAUDE.md repo map; SPEC_UPDATES.md: email-only sign-up for now, Supabase, add-by-username, under-18 flag set by an admin. | Record the stage 1 decisions. |
| 2026-10-20 14:22 | Invite people from contacts: "Send invite" opens the phone's share sheet with your add-me link, "Show QR code" shows the same link for in-person adds, and opening the link asks before sending a request. | Nevin chose invite links over contact matching; nothing from the address book is uploaded. |
| 2026-10-20 14:54 | README: set up custom SMTP before editing email templates, with Resend settings. | Supabase locks templates until custom SMTP is on. |
| 2026-10-20 15:15 | README: run the app in the iPhone simulator instead of Expo Go on a phone. | The App Store Expo Go doesn't support SDK 58. |
| 2026-10-20 16:14 | Added `.nvmrc` (Node 26) and a README note on supported Node versions. | Node 25 broke `expo start` on Nevin's Mac. |
| 2026-10-20 16:26 | Set the iOS bundle ID and Android package (`com.nevingeorge.atproject`); README steps to run on your own iPhone with a free Apple ID. | Nevin wants to try it on his phone. |
| 2026-10-22 11:40 | Stage 2: the real home screen. Create a post at the top (pick a prompt or write freely, optionally add a photo), then your connections' posts you haven't seen yet, then "Nothing else to see here!", Add a connection and About. Profile circle in the top right. | Next stage after stage 1, following the home screen sketch in the spec. |
| 2026-10-22 11:40 | Posts database (`supabase/migrations/20261022000000_posts.sql`): posts go to all your connections, a post counts as seen once half of it has been on screen for a second and then isn't shown on home again, and photos live in a private storage bucket that only the author and their connections can read. | Spec: no feed, show only unviewed posts. Privacy is enforced by the database. |
| 2026-10-22 11:40 | "Your posts" screen (from your profile) to see and delete everything you've posted, photos included. About page placeholder. | Spec: full control over your data. About text is Nevin's to write. |
| 2026-10-22 11:40 | Database tests for post visibility, seen tracking, who can post and delete, and photo access. | These are the privacy rules most likely to break silently. |

# Spec updates

Decisions made after the spec PDF was written. Where an entry here conflicts with the PDF or `project_overview.md`, this file wins until the PDF is updated.

## 2026-10-20

### Product rules

| Topic | Decision |
| --- | --- |
| Connection cap | 250 for adults (was 150 in the spec). 150 for under-18 users. The cap counts all connections, in groups or not. |
| Under-18 status | Age must be verified, not just self-reported. |
| Group membership | Every member of a group must be connected to every other member. This intentionally limits group size and how many groups a person can join. Groups are capped at 30 people (from the spec). |
| Hiding content | Both rules apply: a post is not shown again once viewed, and messages older than one month are hidden behind "view older messages". |
| Short videos | Allowed. They are only sent to your own connections or groups, never broadcast. The length cap exists for storage and cost, not addiction. v1 cap: 60 seconds, encoded at 720p, max 25 MB per video. At roughly 3 Mbps, 60 seconds is about 22 MB. Revisit once real storage and bandwidth costs are known. |
| Sign-up | Phone number or email. Stage 1 is email only (one-time code, no password); phone numbers may come later. |
| App name | Undecided. "ceramic ai" on the home screen sketch is only the paper's letterhead and has nothing to do with the product. |

### Build approach

| Topic | Decision |
| --- | --- |
| Platform | React Native with Expo: one codebase for iOS and Android. |
| Code quality | Minimal, clean, production-grade code, built with future scale in mind. |
| Delivery | Build in simple stages and test each one with friends. |
| v1 scope | Accounts, connections with the caps above, groups, text and image posts with prompts, 1:1 and group chat, the single-page home screen, and the About page. Voice memos, video, drawings, polls, shared docs, calendars, and canvases come later. |
| Encryption | v1 uses standard encryption (in transit and at rest). True end-to-end encryption is required for the final product. |
| Info pages | Live inside the app for now; a public website may come later. Nevin writes all page text. Unfinished pages are shown as clearly marked placeholders, and none of the text is AI-written. |

### Stage 1 build choices

| Topic | Decision |
| --- | --- |
| Backend | Supabase (hosted Postgres plus auth). It's plain Postgres, so it can move to AWS (RDS or Aurora) later if needed. |
| Finding people | You add someone by typing their exact username, or through their invite link or QR code. There's no search, browsing or suggestions. |
| Adding from contacts | Invite links, not contact matching. You pick a contact through the phone's share sheet (Messages, Mail and so on) and send them your add-me link; the app never reads or uploads your address book. Opening a link asks before sending a request. Contact matching may come later as opt-in. |
| Private profiles | Before a request is accepted, the person receiving it sees the sender's name and username; the sender sees only the username they typed. |
| Declined requests | Deleted silently; the sender isn't told and can ask again later. Blocking comes later. |
| Under-18 verification | Not built yet. An admin marks a user as a verified minor in the database, which sets their cap to 150. Nobody else can see that flag. |

## 2026-10-22

### Stage 2 build choices

| Topic | Decision |
| --- | --- |
| Who sees a post | Every post goes to all your connections for now. Posting to a group or to one person comes with groups and chat. If you remove a connection, they stop seeing your posts. |
| When a post counts as seen | Once at least half of it has been on screen for a second. It stays on screen until you leave the home screen, then isn't shown there again. There's no pull-to-refresh; home reloads when you come back to it or reopen the app. |
| Order | Unseen posts are shown newest first. No ranking. |
| Post contents | Text up to 2,000 characters, an optional prompt, and at most one photo. Photos are shrunk to 1600 pixels wide before upload to keep storage small. Series of photos come later. |
| Prompts | The four prompts from the spec, with two typos fixed ("What's on your mind?", "What's something you're grateful about from the last week?"). Under-18 prompts come later. |
| Your own posts | Not shown on your home screen. You can see and delete them under Profile > Your posts; deleting removes the photo too. |

### Stage 3 build choices (groups)

| Topic | Decision |
| --- | --- |
| Default groups | Everyone starts with two empty groups, "Close friends" and "Family". They work like any other group: you can rename or delete them. |
| Who runs a group | The person who creates it owns it. Only the owner adds people, removes people, renames it or deletes it. Anyone else can leave. Group chat comes in a later stage. |
| Adding people | The owner adds connections directly; there's no invite to accept, since everyone in the group is already connected to everyone else. The app only lists connections who are connected to everyone already in the group. |
| Removing a connection | Keeps every group all-connected. In each group you both belong to, you leave, unless it's your group, in which case they're removed. |
| Posting to a group | A post goes to all your connections or to one group. Members who join later don't see posts made before they joined, and people who leave stop seeing the group's posts. |
| Deleting a group | Also deletes every post made to it, so those posts never fall back to being shown to all connections. |

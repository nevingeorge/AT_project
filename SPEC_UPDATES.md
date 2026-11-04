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
| Sign-up | Phone number or email. Stage 1 is email only (one-time code); passwords were added on 2026-10-29 (see below). Phone numbers may come later. |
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
| Under-18 verification | Replaced on 2026-11-03, see "Under-18 mode" below. |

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
| Default groups | Everyone starts with one empty group, "Family" (changed 2026-11-03; "Close friends" is no longer a default, since two people's default groups with the same name looked like duplicates). It works like any other group: you can rename or delete it. |
| Group size in v1 | v1 is for close connections, so most groups will likely be under 10 people (the cap is still 30). Larger groups of less personal connections belong in apps like WhatsApp. |
| Who runs a group | The person who creates it owns it. Only the owner removes people, renames it, deletes it or changes who can invite. Anyone else can leave. Group chat comes in a later stage. |
| Joining a group | Any member can invite one of their connections, which puts them in the group's queue. They join only once they say yes and every member of the group approves, since everyone in a group must be connected. Joining then connects them with any member they weren't connected to yet (within everyone's connection cap). One "no" from a member or from the invited person removes the invite. Pending invites count toward the 30. |
| Who can invite | A group setting, set by the owner: everyone in the group (the default) or only the owner. |
| Removing a connection | Keeps every group all-connected. In each group you both belong to, you leave, unless it's your group, in which case they're removed. Any pending invite that would put the two of you in a group together is dropped. |
| Posting to a group | A post goes to all your connections or to one group. Members who join later don't see posts made before they joined, and people who leave stop seeing the group's posts. |
| Deleting a group | Also deletes every post made to it, so those posts never fall back to being shown to all connections. |

## 2026-10-29

| Topic | Decision |
| --- | --- |
| Passwords | You sign up with an email and a password, then confirm the email with a code sent to it (Nevin asked for passwords at sign-up). You sign in with your password. An emailed code also signs in existing accounts, which is how you get back in if you forget your password, then you change it on your profile; there's no separate reset email. Passwords need at least 8 characters, with lowercase and uppercase letters, a number and a symbol. |

### Stage 4 build choices (chat)

| Topic | Decision |
| --- | --- |
| Who you can message | Any of your connections, one-on-one, and any group you're in. Each group has one group chat. |
| What a message can be | Text only, up to 2,000 characters. Photos, voice memos and video in chat come later. |
| Who sees a message | 1:1 messages are seen by the two of you while you're connected. Removing the connection hides the chat from both of you (it comes back if you reconnect). Group messages follow the group post rule: people who join later don't see what was said before they joined, and people who leave stop seeing the chat. Deleting a group deletes its chat. |
| New messages on home | Home lists only chats with messages you haven't read, as "New messages" and "New group messages", each with how many are new. "All messages" lists every chat, most recent first. A chat counts as read once you open it. |
| Older messages | A chat shows the last month. "View older messages" shows the rest. |
| Live updates | New messages appear while a chat is open. Home and the chat list don't update live; they refresh when you come back to them, like posts. No push notifications yet. |
| Deleting messages | You can delete your own messages (long-press), which removes them for everyone. |
| Chat history setting | See "Chat history setting" below. |

### Chat history setting

| Topic | Decision |
| --- | --- |
| Options | Each chat keeps its messages for 1 day, 1 week, 1 month, 1 year or forever, as in the spec. Forever is the default. A month is 30 days and a year 365. |
| What it applies to | The whole chat history, not just new messages: messages older than the setting are deleted for everyone in the chat, including ones sent before it was changed. Shortening it asks first, then deletes older messages straight away. After that, old messages are deleted every 15 minutes, so one can last up to 15 minutes past its time. |
| Who can change it | In a 1:1 chat, either person. In a group, only the owner, like the group's other settings. Everyone in the chat sees the current setting at the top of the chat. |

### Photos in chat

| Topic | Decision |
| --- | --- |
| Photos in chat | A message can have one photo, with or without text. Photos are shrunk to 1600 pixels wide, like post photos, and only people who can see the message can see the photo. Deleting the message deletes the photo. Voice memos and video in chat come later. |

### More post types

| Topic | Decision |
| --- | --- |
| Post types | You pick what you're sharing: Write (text, with photos if you like), Short video, Voice memo, Drawing, Link or Poll. Each post is one of these, with optional words (a poll needs its question). Any prompt works with any type except polls. Canvases, shared docs, calendars and reading lists come later. |
| Photo series | Up to 10 photos in a post, each with an optional caption of up to 300 characters. They're shown one under another, like a blog post, not swiped through. A single photo is just a series of one. |
| Short videos | Picked from your library, up to 60 seconds and 25 MB, as agreed on 2026-10-20. On iOS the picker lets you trim it and exports it at 720p. Android has no built-in compression, so a longer or bigger video is refused with a message. Videos only play when tapped, and don't loop. |
| Voice memos | Recorded in the app, up to 5 minutes (it stops itself at 5). Recorded as mono 64 kbps audio, about 2.4 MB at the longest, so the cap is for cost, like videos. |
| Drawings | Drawn with a finger on a square canvas, in 7 colors and two line widths, with undo and clear. Saved as the lines themselves, not a picture, so they're tiny. No photo editing or filters yet. |
| Links | Any web address, shown as the site's name and the full address, opened in the browser when tapped. The app doesn't fetch previews, so it never visits the link for you. |
| Polls | A question with 2 to 6 options. Everyone who can see the post can vote once and change their vote. The counts are shown to the author and to people who've voted, never who voted for what. Like any post, a poll leaves home once you've seen it; the author can see the results under Your posts. |
| Deleting a post | Deletes its photos, video or voice memo too, including when a group or account is deleted. |

### More prompts

The spec's four prompts stay. These six are drafts written by Claude, including the spec's trip recap template, for Nevin to reword or replace (they're in `src/lib/posts.ts`):

- Recap a recent trip: where did you go, and what was the best part?
- What's something you made or worked on lately?
- What's a song, book or show you've been enjoying?
- What's something new you learned recently?
- Who's someone you're thankful for, and why?
- Share a photo from your week and the story behind it.

## 2026-11-03

### Under-18 mode

| Topic | Decision |
| --- | --- |
| Age verification | Nevin chose this on 2026-11-03. After making a profile, the app asks the phone for the age range Apple or Google has on file (set by a parent for a child's account, declared by the person, or confirmed where the law requires it). If the phone has none, the person types their date of birth, once. Anyone shown to be under 18 by either is in under-18 mode. We only see the range, or the birth date when typed, and nobody else can see either. |
| Later: face-based check | Before a public launch, anyone who says they're 18+ without a confirmed range from Apple or Google will do a one-time face-based age estimate with a vendor. Not built yet. Until then, a teen with a modified app or a false birth date could get past the check. |
| Minimum age | 13. Under-13s can't get past the age check. |
| Turning 18 | Under-18 mode lifts by itself: on the 18th birthday when a birth date was typed, or once the phone's age range says 18+ (it's re-checked each time the app starts). Any later range saying under 18 turns it back on. |
| Adults and minors | Adults can start a connection with a minor, the same way as with anyone (exact username or invite link, and the other person must accept). |
| Prompts | Under-18 users see their own set of prompts on home, drafted by Claude for Nevin to reword (in `src/lib/posts.ts`). |
| Telling the user | Your profile says when you're in under-18 mode and that your cap is 150. |
| CSAM detection | Later. |
| iOS | The phone's age range on iOS needs the paid Apple Developer Program, so until then iOS asks for a date of birth. |

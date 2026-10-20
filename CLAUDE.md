# CLAUDE.md

Guide for agents working in this repo. Read this first.

## What this project is

A non-addictive social app for close friends and family: an "Alternative Tech" replacement for Instagram, Facebook and Snapchat (not for iMessage or WhatsApp). The app's name is still undecided.

Core rules from the spec:
- At most 250 connections per adult, 150 per verified under-18 user (see `SPEC_UPDATES.md`). Groups of up to 30 (defaults: close friends, family).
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

There is no app code yet.

| Path | What it is |
|---|---|
| `Alternative_Tech_Project.pdf` | The spec (source of truth) |
| `project_overview.md` | Markdown copy of the spec |
| `SPEC_UPDATES.md` | Decisions that override the spec |
| `CHANGES.md` | Change log; update it after every set of changes (see below) |
| `README.md` | Placeholder |
| `Signal/` | Local-only reference code, gitignored (see below) |

### `Signal/` (reference only)

Unmodified clones of Signal's open-source repos, kept for reference while designing the app's security and messaging. It's in `.gitignore`, so it only exists on Nevin's machine and is not part of this codebase.

- `Signal-Android`, `Signal-iOS`, `Signal-Desktop`: the client apps
- `Signal-Server`: the server (Java). Some files may be unreadable because iCloud has offloaded them.
- `libsignal`: the core crypto library (Rust, with Java/Swift/Node bindings)

Don't edit these clones, and don't search the whole folder without excluding `Signal/` (it's ~23,000 files and ~6 GB). Signal's code is AGPLv3, so copying any of it into this project makes the project AGPLv3 too. Flag that before reusing code.

## How to work here

- Think before coding: state assumptions, surface tradeoffs, and ask when something is unclear.
- Keep it simple: the minimum code that solves the problem, nothing speculative.
- Write tests for significant changes, only for parts that could reasonably break.
- After each set of changes, add a row to `CHANGES.md` with the date and time (Pacific), a short summary, and optionally why.

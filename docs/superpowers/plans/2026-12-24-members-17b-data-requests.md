# Members 17b: data requests

**Goal:** record what a member asks about their own data, show each request and its deadline, and answer it, an erasure included.

**Architecture:** a "Data requests" entry in the Members workspace with two lists, "Requests" and "Records to erase", and a page for each request with its actions. A request is recorded from the member's record. The file for an access request goes through a same-origin route, as documents do.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (Consent and data requests); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Data-subject requests". Platform at `8161a2e` (platform pull request 780).

## Rules

- **Who.** Every route is checked tenant-wide, so a branch grant opens nothing. The list needs `data_subject_request.view`, which opens the workspace by itself.
- **The list starts with open requests**, the nearest due date first. Unfiltered, the platform would put the oldest answered ones first.
- **Names.** The platform names no member (MG-14). A reader of members sees each one's name and number; anyone else sees part of the id, and an erasure's own page names its member for everyone.
- **Recording** starts at the member's record, so it also needs `member.view`. The due date is optional on the form, and the platform's refusal says at the field whether it is needed (MG-15).
- **An erasure** is approved by a second person, who types the member number, or the name of somebody without one. A current member and an application still being decided can't be erased, and the page says so instead of offering it.
- **The platform opens a withdrawal's request itself**; it can be completed or refused, never recorded by hand.
- **The file** for an access request holds identity numbers in full, and each download is recorded. It doesn't complete the request.

## Tasks

- [x] Contract, query, rules, reads, schema and actions. Tests first.
- [x] Fake API: the eight routes and their refusals, five seeded requests, and a withdrawal that opens one.
- [x] Lists, request page, form and the download route.
- [x] Browser tests in `e2e/members-data-requests.spec.ts`.
- [x] Contract document, plan index, README, AGENTS.md. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- The names on a page are one read for each member on it, at most the page's size.
- An answered or erased request must offer no action, also after somebody else answered it.

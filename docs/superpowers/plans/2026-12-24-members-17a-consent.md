# Members 17a: consent

**Goal:** show what a member agrees to now and every answer they gave, and record a new one.

**Architecture:** a "Consent" tab on every member's record: a table with a line for everything that can be asked, and the paged history. One page records an answer, for a member of any status. `MemberFormPage` is the shell of a form about a member who need not be an applicant.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (Consent and data requests); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "consents". Platform at `8161a2e` (platform pull request 780).

## Rules

- **What is in force.** The platform's `current` has the newest entry per purpose **and** channel, so a "no" to every channel can stand beside an older "yes" to one. The later of the two decides, and marketing is shown by channel (MG-16).
- **Not asked is not consent**, and the page says so.
- **An answer is never changed.** Another one follows it. A retry under the same key repeats the first; a form sent again after it was saved is told so.
- **A withdrawal opens a data request** on the platform, whose answer doesn't mention it. The form says so before it is sent, and only where a consent is in force.
- **The wording's version** is typed: nothing lists them (MG-16).
- **Who.** `member_consent.record` at the member's home branch, with that branch or all branches selected. Nothing is recorded about somebody whose details were erased.

## Tasks

- [x] Contract, rules, read, schema and action. Tests first.
- [x] Fake API: the read, the write and its refusals; two seeded entries.
- [x] Tab and page.
- [x] Browser tests in `e2e/members-consent.spec.ts`.
- [x] Contract document, plan index. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- Two entries recorded within one second: compare them as instants, never as text.
- A channel chosen before the purpose was changed must not be sent.

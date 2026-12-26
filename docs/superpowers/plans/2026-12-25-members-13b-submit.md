# Members 13b: submit an application, and a tab for each stage

**Goal:** the author of a complete application sends it for checking, and everybody finds applications by what they wait for.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`, "Applications" and "The record". Platform at `a3dd670`:
`MemberSubmission.kt`, `JooqMemberStore` (the order of the lists).

## Decisions

- Submit replaces the header's "next section" button once `readiness` is complete. It is left out, never disabled, while something is missing
  or couldn't be checked: the platform would refuse it. No seeded pack states the KYC keys, so Submit waits for that (it is the pack's, not
  the app's).
- The confirmation says that the application can't be changed while it is checked.
- A refusal after all reads as the section list does ("Needs a photo."). A number another member holds is named by its type, never the member.
- Stages are routes under one layout, not a filter: the platform lists one status at a time, and each stage is one person's queue.
- The first three stages show the day of submission; drafts and withdrawn applications show the day they were started.

## Tasks

- [x] `stages.ts`, the `(lists)` layout, its two pages and `ApplicationList`.
- [x] `submitApplication`, `submissionRefusal` and Submit in `MemberActionsBar`.
- [x] The fake API's `submit`, the order of the lists, and the scenario `members-queue`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Submit appears for the author alone, at the selected branch, on a complete draft.
- A stage's list keeps its status whatever `status` the address carries.

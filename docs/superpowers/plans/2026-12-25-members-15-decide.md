# Members 15: send back, reject, approve and admit

**Goal:** a second person decides on a checked application, and an approved applicant becomes a member.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`, "The record". Platform at `a3dd670`:
`MemberReviewService.kt`, `MemberAdmissionService.kt`.

## Decisions

- Everything is in the record's header: Approve is the filled button, Reject the outlined one, and sending back is in the menu, also while
  the numbers are being checked. The Applications tabs are the queues; nothing is decided from a list, where nobody has read the application.
- Reject says that it is final and that something to correct is sent back instead.
- Admission is a step of its own after approval, as the platform has it: Admit as a member, on the To admit tab.
- An act's words are one entry of a table (`DIALOGS`), so that seven acts share one dialog.
- A refusal of an admission starts with "Nobody was admitted" and says who can put it right. What the entrance fee is, and what is wrong with
  it before the button is pressed, comes with chunk 16.

## Tasks

- [x] `applicationActs` and `branchNote`; the four actions; `MemberActionsBar` over one table.
- [x] The fake API's `return`, `reject`, `approve` and `admit`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nobody decides on an application they started or submitted.
- The author of an approved application still withdraws it, and never admits it.

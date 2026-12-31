# Deposits 9: requests, pledges and holds, and one approvals page

**Goal:** staff ask to freeze, unfreeze, bring back or hold an account, a second person decides, and everything in Deposits and savings that waits
is one list.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 5.1 to 5.5. Platform #588 (requests), #590 (holds) and the
approvals list of the platform's read-only additions, which must be deployed first.

## Decisions

- An act is asked from the account's "More actions" menu with a reason. A legal hold also states the amount and the court order's number, so it has a page of its own; it is
  lifted from its row in the "Pledges and holds" tab, because an account can have several.
- One request waits for an account at a time. While one does, the record says so with a link and offers no other.
- A request has its own page, where it is approved, rejected with a reason, or taken back by whoever asked. The institution's two settings
  (freezing and releasing, legal holds) are read for the asker only.
- Pledges are shown and never changed here: the loan makes and ends them.
- The approvals page is Payments' page made general: `lib/approval-kinds.ts`, `ApprovalList` and `ApprovalTable`. Payments moves onto them.
- Ending a fixed deposit early is decided on the same page, but asked with its own screens. Unclaimed savings and yearly interest join the list
  with their screens; until then a row of a kind this version doesn't know says "Other" and has no link.

## Tasks

- [x] The shared approvals pieces, with Payments on them.
- [x] The requests' contract, rules and actions, with their tests.
- [x] The dialogs, the tab, the request's page and the approvals page.
- [x] The menu, Home's count and the two settings.
- [x] The fake API, its scenarios and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Whoever asked never sees Approve while the setting is on, or when it can't be read.
- A second request is never offered beside one that waits, and a refusal says why.
- Payments' approvals page works as before.

# Members 19: KYC reviews and standing

**Goal:** staff see whose details have to be checked again, one person submits the review, somebody else approves or returns it, and a member's record says what limits them today.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform at `ab99835`: `KycReviewController.kt`,
`KycReviewQueueController.kt`, `MemberStandingController.kt`, `KycReviewService.kt`, `MemberStandingReader.kt`.

## Decisions

- **KYC reviews** is a list beside Changes, on every open review, with filters for status, overdue and a date. It opens the member's own
  **KYC reviews** tab, because what is reviewed is the record itself.
- The open review is acted on from the record's header, and only on that tab: elsewhere a review that isn't due for a year would take the
  header's one filled button. `KycHeader` swaps the header's actions by the address.
- The newest review is the only one that can be open, so the header reads one row of the list.
- Submit and Approve are left out while a change to the member waits, or once they are leaving, and a note says so. Whatever else is missing
  is known only from the refusal, which names one thing at a time (MG-23).
- **Standing** is a card on the overview of whoever was admitted: what limits them, whether their KYC is up to date, when the next review is
  due, and for a joint, group or corporate member how many can sign.
- No pack states how often members are reviewed yet, so both lists are empty until one does, and the tab says why.

## Tasks

- [x] `modules/members/kyc`: contract, rules, query, service, actions, tables, the header and the standing card.
- [x] The queue, the record's tab, the overview's card, the navigation item.
- [x] The fake API's reviews and standing (`routes/member-kyc.mts`) and the scenario `members-kyc`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Who submitted a review never sees Approve or Return, and nobody else sees Withdraw.
- The record's own header actions are unchanged on every other tab.
- An approval shows the finished review and the next one without a reload.

# Members 14: check identity numbers, and complete the checks

**Goal:** a second person checks each identity number of a submitted application against its document, and passes it on to be decided.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`, "The record". Platform at `a3dd670`:
`IdentityVerificationService.kt`, `MemberReviewService.completeVerification`.

## Decisions

- The check is a dialog on the number's row of Identity and contacts: one question and one number. The number recorded is never put beside the
  box, and the dialog says why.
- The document isn't asked for: each number has one that proves it, so the dialog names it and the action sends it.
- "It doesn't match" records a failed check without a number. The application then can't go on, and the tab says that somebody who decides on
  applications can send it back.
- The header leads to the numbers while one is open, then offers Complete checks. Neither shows to who started or submitted the application,
  nor on another branch than the selected one, where the header's note says to choose it.
- The checks of a number are a page of their own under the tab, paginated, not a column: a number sent back can be checked many times.

## Tasks

- [x] `modules/members/verification`: rules, contract, service, action, the dialog and the table.
- [x] `canVerify` and `branchNote` in `acts.ts`; `completeChecks`; the header and the tab.
- [x] The fake API's `verifications` and `complete-verification`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- What was typed stays after a mismatch, and never reaches a URL.
- A number that failed can be checked again and pass.

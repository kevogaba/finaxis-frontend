# Members G5: withdraw an application, and its history

**Goal:** an application nobody wants any more can be ended (MG-3), and a member's record says what happened to it, who did it and why
(MG-4).

**Spec:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Acts on an application, and its history". Platform at `a3dd670`:
`MemberWithdrawalService.kt`, `MemberApplicationQueryService.transitions`.

## Decisions

- `applicationActs` is the one place that says what somebody can do to a whole application. Submit, verify, return, reject, approve and admit
  join it in chunks 13b to 15, and `MemberActionsBar` holds their buttons and dialogs.
- Withdraw is in the "More actions" menu, red and last, with a required reason. It is left out for whoever can't.
- History is a tab of every member's record, not of applications alone: admission, dormancy and exit are in the same log.
- The Overview says why an application was last sent back, rejected or withdrawn.
- A person is named only where the reader holds `user.view` (MG-22). The reader is "You".

## Tasks

- [x] `acts.ts`, `act-actions.ts`, `member-actions-bar.tsx` and their tests.
- [x] `listMemberTransitions`, the History page and its table.
- [x] The fake API's `withdraw` and `transitions`, and the scenario `members-returned`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An author without `member.capture` but with `member.approve` may still withdraw.
- The action's version is the one the page showed, so a change in between is refused.

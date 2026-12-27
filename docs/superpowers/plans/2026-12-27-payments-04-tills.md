# Payments 4: tills and vaults

**Goal:** a supervisor sees where each branch's cash is and who holds it, adds the tills and vaults, and decides the difference of
a till that was counted short or over.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 2 (the boards Tills and Till). Platform #570 (V114) and #574,
`TillController`, `TillSessionController`, `TillVarianceService`.

## Decisions

- `/payments` now opens on the tills for who may view them anywhere, and on the accounts for the others. A reader at one branch
  sees that branch's tills, with a note.
- A till's name and limit change at once. Its kind, branch and code never change, and the form says so before it is added.
- Approving a difference posts to the ledger, so it is offered only with the till's own branch selected. The record says which one
  to select otherwise.
- There is no way to reject a difference: a wrong count is made again by the person who holds the till, and the page says that.
- The holder never approves their own difference unless the institution switched the second person off, and never reopens their own
  day.
- Closing a till for good is offered only when it is empty and nobody holds it. Cash still on its way is the platform's refusal.
- Taking a till, counting it, its movements and cash between tills come next.

## Tasks

- [x] Contract, rules, form rules, service, Server Actions, and their tests.
- [x] The list, the record with its decisions and days, and the two forms.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Every act is gated at the till's branch, not only at the selected one.
- What blocks a difference is said on the page: the branch to select, or that somebody else must decide.
- A list that can't read a till's day says "Not known", never "Not open".

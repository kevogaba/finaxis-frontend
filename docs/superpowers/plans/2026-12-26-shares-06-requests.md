# Shares 6: transfers, reversals and loan offsets

**Goal:** staff ask for a transfer of shares, and a second person decides what waits: transfers, reversals of payments
and shares used to pay a loan.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 4.1 to 4.4. Platform:
`ShareTransferController.kt`, `ShareReversalController.kt`, `ShareOffsetController.kt` and their services.

## Decisions

- One Requests page with a tab for each kind, all opening on what waits. The three lists share one table, one record and
  one set of actions, because their platform answers share a shape.
- A transfer is asked for from the account it leaves. The receiver is found by member number or name through the member
  search, and only their id goes in the address (platform ADR 0062 P11).
- An applicant may be named as the receiver, and the page says the approval waits for their admission.
- Asking posts nothing, so it needs no selected branch. Approving posts, so it needs the account's branch selected.
- A transfer is approved with the date and the minute number of the committee that agreed.
- Whoever recorded a payment never approves its reversal, whatever the institution's setting says (platform ADR 0064 S12).
- An offset is only read, rejected or withdrawn. The module that lends approves it together with the loan.
- Whether a second person is needed is read only for the person who asked; nobody else's page depends on it.

## Tasks

- [x] The contracts, the rules, the schemas and their tests.
- [x] The lists, the records, their dialogs and the transfer form.
- [x] The fake API's reads and writes, scenarios and specs.
- [x] AGENTS.md, README and SG-8.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- A transfer between branches also needs the permission to post between branches: say so before the attempt.
- The receiver's account can't be read by a branch-scoped person: say what isn't known, never show zero.
- A request decided in another tab: refused, and the page refreshes to what it is now.
- A transfer asked twice with the same key is one request.

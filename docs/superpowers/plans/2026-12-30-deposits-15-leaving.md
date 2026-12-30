# Deposits 15: members who leave, refunds and loan offsets

**Goal:** staff see what a member's deposits and savings still hold up when they leave, send money that never arrived again, and read the loans
that are to be paid from deposits.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 7.4 to 7.6. Platform #600 (ADR 0068 N11).

## Decisions

- The member's Exits tab names each thing their deposits wait for in a sentence, links to where it is settled, says what completing the exit does
  with the money and by when the law wants the deposits paid back.
- One menu entry, "Refunds and offsets", with a tab each. The families are never read together, so the list always shows one, and the
  choice appears only for a reader of both.
- "Pay again" is offered only for money still owed, to an approver, with the account's branch selected. Otherwise the row says which branch to
  select. It becomes a new payout with its own approval, and the dialog says so.
- A loan offset is only read, rejected or taken back, as shares do it. The module that lends approves it together with the loan.
- Settings gets the switch for the second person of an offset.

## Tasks

- [x] The exit tab, the two lists, the record and its dialogs.
- [x] The switch in Settings, the menu entry and the loading shapes.
- [x] Unit tests, the fake API, its scenarios and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No page offers to approve an offset.
- An older platform, which sends no `refund_due_on`, still opens the Exits tab.

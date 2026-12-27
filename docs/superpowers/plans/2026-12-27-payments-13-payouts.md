# Payments 13: payouts

**Goal:** everybody sees what the institution owes members and how each payment stands, and money held for a member can be paid back.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 4. Platform #572 (V116), which is merged, and
finding a payout by its number, which is a small platform addition of its own.

## Decisions

- Paying members gets a first tab, Payouts, open to whoever may view payouts at some branch. Where members are paid stays the second tab,
  for those who may view them everywhere.
- A payout by bank or mobile money is approved with its payment file (plan 14), so its page offers Approve only for cash and cheques. The
  page says what comes next, and says when the member has no approved account, because then no file would ever pay them.
- Whoever released the money never cancels its payout: the ledger refuses it whatever the setting says. They approve it only where
  `require_maker_checker_for_payout_batches` is off.
- "It was paid" and "It failed" are for a payout that was sent and that no statement answered. A cheque is presented or cancelled instead.
- Money held is paid back from the member's Payments tab, all of it unless less is typed. This works for a member who left too.
- The member's own tab shows their newest payouts, and links to all of theirs. The address carries their id, never their name.

## Tasks

- [x] Contract, query, rules, form, Server Actions, and their tests.
- [x] The list, a payout's page, paying back, the member's tab, the setting.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No act is offered that the ledger always refuses.
- A retry of paying back carries the same reference, so the money is paid back once.

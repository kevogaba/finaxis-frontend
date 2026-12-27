# Payments 5: a teller's own till, and cash between tills

**Goal:** a teller opens a till, sees what is in it and what moved through it, counts it, sends its cash to the vault and closes the
day; a supervisor decides what cash moves.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 2 (the boards MyTill, MyTillOpen, CountTill and
SendCash). Platform #570 (V114), and the platform's own addition for this page: `GET /till-sessions/mine`, a movement's `origin` and
`newest_first`, and `till_id` on the list of transfers. **That addition must be deployed first.**

## Decisions

- Payments opens on My till for who holds a till and doesn't supervise others, and on every till for the rest.
- The page offers one next step: count, send the cash, then close. A till closes empty; a vault closes holding what was counted.
- The count shows what the till should hold and the difference as it is typed. A difference needs a reason and waits for a
  supervisor; the holder can count again until then.
- Where the institution hasn't listed its notes and coins (`cash_denominations`), only the total is asked for.
- Cash stays the sender's until whoever holds the other till counts it in. It must be exactly what was sent. Only then does it post,
  so the branch it arrives in must be the selected one. Between two branches that also takes `journal.post_inter_branch`.
- Whoever asked never approves, unless the institution switched the second person off, and never receives their own cash.
- A counted till offers all of its cash to its own branch's vault; both can be changed.
- Receipts and payouts are plain text in the movements until their pages exist.

## Tasks

- [x] Contracts, rules, form rules, services, Server Actions, and their tests.
- [x] My till, the count, a past day, the two tabs, the transfer and its form.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Every act is gated at its own branch: deciding where the cash leaves, receiving where it arrives.
- What can't be done now says why, and what to do about it.

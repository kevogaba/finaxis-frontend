# Payments 6: receipts, their slips, and taking a member's cash

**Goal:** a teller takes a member's cash, seeing what it pays before anything is recorded, and hands over a printed slip; anybody who may
view receipts finds one by its number and sees what it paid.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3 (the boards Receipts, Receipt, Slip, TakeCash
and PhoneTake). Platform #573 (V117), #578 (V120), and the platform's own additions for these pages: `GET
/members/{id}/obligations?amount`, and `receipt_number` on the list. **Those additions must be deployed first.**

## Decisions

- Taking cash is two pages: who pays and how much, then what it pays. The address of the second holds the member's id and the
  amount, never their name or number, and nothing is recorded until the teller takes the cash.
- The by-laws make the split. The teller can change it, and only then is a split sent, so an untouched one is worked out again
  when the money is recorded.
- What is given to nothing is held for the member.
- Every receipt needs a reference, and cash often has none. One is made from the form's own key, so a second try is the same receipt,
  and it is never shown as if the member gave it.
- The slip prints from the browser, alone on the paper: a roll by the printer's own size, or A4 from the menu. It names the
  member's number, never their name (owner decision, 2026-12-27).
- After taking cash the receipt offers "Next member"; opened later, it doesn't.
- Money above the teller's own limit is refused with what to do. Asking a colleague to approve it comes with the next pull request.

## Tasks

- [x] Contracts, query, rules, form rules, services, Server Actions, and their tests.
- [x] The receipts list and record, the slip, taking cash, and the links from My till and its movements.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name or number of a member in an address, a title or a log.
- A retry never takes the same money twice, and says so when the first try was recorded.

# Payments 8: cheques received

**Goal:** an officer records a cheque a member pays with, and later says what the bank did with it: paid it, or not.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3 (the boards Cheque and Cheques). Platform #580
(V122), which is merged. Cheques the institution draws come with payouts.

## Decisions

- Cheques received is a second tab of Receipts, because each cheque has a receipt. A cheque has a page of its own, and the record of
  one the institution drew is not shown here yet.
- Two pages, as for cash: the member's number, then what is printed on the cheque under the member's name. The address holds the
  member's id alone.
- One choice, Paid into, stands for two accounts: the bank account and the account of its branch where the cheque waits. The second
  is named only where a branch has several.
- "The bank has paid it" needs `receipt.record` at the cheque's branch. "It bounced" needs `receipt.approve_reversal` there, and is
  never offered to whoever recorded the cheque: no setting changes that.
- The confirmation of a bounce says which fee the by-laws charge, where the reader may read them.
- A statement clears a cheque by itself later (platform #579); this page is for doing it by hand.

## Tasks

- [x] Contract, query, rules, form, services, Server Actions, and their tests.
- [x] The tabs, the list, the two pages of the form and the record.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name or number of a member in an address, a title or a log.
- A cheque pays nothing before it clears, and the page says so.

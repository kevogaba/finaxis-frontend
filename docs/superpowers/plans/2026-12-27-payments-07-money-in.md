# Payments 7: money already in a bank account or float

**Goal:** an officer records money that reached the institution's bank account or float: a member's, an employer's for its staff, or
money nobody is known to own yet. Cash stays at the till.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3 (the board ReceiptNew). Platform #573 (V117)
and #577 (V119), and `GET /members/{id}/obligations?amount` as for taking cash, **which must be deployed first**.

## Decisions

- The same two pages as cash: where, how much and whose, then the bank's details and what the money pays. The address holds ids and
  the amount, never a name or number.
- The bank's reference is always typed: it is what stops the same money being recorded twice for an account, and what a statement is
  matched by later.
- Only a member's money is split. An employer's waits for its list (check-off), and unknown money waits as unidentified.
- An account is offered when it is in use, isn't for cheques, and is kept at a branch where the officer records money.
- No branch has to be selected: the platform posts at the account's own branch.
- The day the money arrived isn't after today's business date; the platform judges it again.
- Cheques come with the next pull request: they are not money yet.

## Tasks

- [x] Form rules, services, Server Actions, and their tests. The split's own part of the page is shared with taking cash.
- [x] The two pages and the link from Receipts.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name or number of a member in an address, a title or a log.
- A payer the form lost is refused, never recorded as money nobody owns.

# Payments 20: money to and from the bank

**Goal:** a person moves money between a vault, a bank account and a float, and sees what left and hasn't arrived yet.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 5. Platform #576, which is merged.

## Decisions

- It is a tab of Tills and cash, "To and from the bank". Cash between two vaults stays under My till.
- One person asks, another approves, and whoever holds the vault or works at the account's branch sends it and confirms it.
- Money into an account is confirmed only by choosing the line of its statement that shows it. Where no statement shows the amount, the
  page says to import one first. Money into a vault is counted.
- "Late" is a choice of the Status filter: what was sent and should have arrived before today.
- Calling off what was sent undoes it in the ledger, so it is offered only to a person who may reverse a journal, at the branch it left.
- An approved account's page now says what is on it, against what it should keep.

## Tasks

- [x] Contract, query, rules, form, service, Server Actions, and their tests.
- [x] The tab, the record, the form, and the links from My till and from a difference.
- [x] The balance on an account's page.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nobody confirms money at a branch that isn't selected, or a vault they don't hold.
- An account is never credited from a typed amount.

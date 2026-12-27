# Payments 16: cheques written

**Goal:** the institution pays an approved payout with a cheque, and says what became of it.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 4 (the board ChequesOut). Platform #580 (V122),
which is merged.

## Decisions

- A cheque is written from its payout: which bank account, and the number printed on it. The money leaves the account in the books at once.
- Cheques written is a tab of Paying members. Each cheque has a page of its own, as the ones members pay with do, where the two acts are.
- "The bank paid it" confirms the payout. An imported statement will do the same.
- A cheque is cancelled by a colleague only: the ledger refuses whoever wrote it, and no setting changes that. The page says to ask the bank
  to stop it first. The payout then fails and the member is owed the money again.
- Writing one needs a view of the bank accounts, because the form offers them.

## Tasks

- [x] Contract, query, rules, form, Server Actions, and their tests.
- [x] The tab, the cheque's page, the form, the payout's page.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nothing suggests handing a cheque over before the platform recorded it.
- No name of a member in an address or a title.

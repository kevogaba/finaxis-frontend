# Deposits 3: the accounts, their statements and the member's Deposits tab

**Goal:** staff find what a member saves, see what moved it, and hand over a statement.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, the boards about accounts. Platform #588 and #594 (`V127`), and the
`number` filter of the account lists, which the platform adds for this page.

## Decisions

- The module opens on Accounts. Each family is a tab for whoever holds its view at any branch.
- The search takes an account's number or the member's, matched whole. The platform compares, so nothing is searched in the browser.
- One type serves both families: what only savings have is one part, `null` for member deposits.
- "On hold" is what pledges and legal orders keep. The page says the balance, the part on hold and the rest, never one without the others.
- The statement works as the account ledger does: dates and one sealed cursor in the address, and a refused cursor starts again.
- Printing reads every page of the dates first, at most 1,000 movements, and prints nothing rather than a part. The paper carries the
  member's number and never their name.
- A member's tab shows the two families in two cards with their own totals and never one sum. A total is left out when an account may be missing.
- A refused cursor of any statement is recognised by its own codes, which also mends the statement of a share account.

## Tasks

- [x] Contract, query, rules, service and the read for paper, with their tests.
- [x] The lists, an account's record with its movements, its statement, printing.
- [x] The Deposits tab on the member's record.
- [x] The fake API's routes and scenarios, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- A reader of some branches is told so, and no total is shown to them.
- Nothing about a member deposit says or suggests that it can be taken out.
- The member's name is in no address, no page title and on no paper.
- A movement posted while somebody pages a statement restarts it and says why.

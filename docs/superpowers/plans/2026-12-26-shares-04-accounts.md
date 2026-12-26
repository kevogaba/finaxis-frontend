# Shares 4: members' share accounts

**Goal:** staff see what each member has paid for shares, what moved it, and a statement between two dates.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 3.1, 3.2 and 3.7. Platform:
`ShareAccountController.kt`, `ShareStatementController.kt`.

## Decisions

- Shares opens on Accounts for whoever may view them, else on Products (`sharesLanding`).
- `share_account.view` is read target-aware: a holder at one branch opens the module and sees that branch's accounts,
  with a sentence saying so. Another branch's account is refused, never "not found".
- A row carries the member's id only, so names are read one member a row,
  at most the page's size, and a member the reader can't open shows a short id.
- The statement works as the account ledger does: the dates and one sealed cursor in the address, First page instead of
  Previous, and a refused cursor starts again from the first page and says why.
- A member's holding is added up only when every account is on the page and the reader sees every branch; a partial sum
  would read as the whole. Only compulsory shares count towards the by-laws' least.
- Reversed payments stay in the list, marked, beside the reversal that undid them.

## Tasks

- [x] Contract, query, rules and service, with their tests.
- [x] The list, the record's Overview and Statement, and the member record's Shares tab.
- [x] Navigation, landing and Home's card.
- [x] The fake API's routes, scenarios and specs.
- [x] AGENTS.md, README and SG-6.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- Someone who holds the permission at one branch only, on the list, a record and a member's tab.
- A product with no approved terms has no whole shares to show.
- An account closed when its member left still opens, with its history.
- A payment posted between two pages of a statement restarts it.

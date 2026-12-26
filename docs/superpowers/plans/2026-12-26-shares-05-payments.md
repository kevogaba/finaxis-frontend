# Shares 5: payments, their reversal and where dividends go

**Goal:** staff record a member's payment for shares, undo one recorded by mistake, and note where an account's dividends go.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 3.3 to 3.6. Platform:
`ShareContributionController.kt`, `ShareMovementController.kt`, `ShareAccountController.kt`, `ShareMovementService.kt`,
`ShareReversalService.kt`.

## Decisions

- A payment posts at once and needs no second person; the form says so and shows what the account holds after it.
- The payer is found by member number in a request's body, and the address holds ids only (platform ADR 0062 P11).
- The ledger posts only into the selected branch, and an account never changes branch. A payment is offered where the two
  match; anywhere else the page says which branch to select.
- Only products with approved terms are offered. Without the products' view, only those the member already holds.
- A payment is reversed from its row, with a reason, by someone who holds both `share_movement.reverse` there and
  `journal.reverse`, and never by whoever recorded it (platform ADR 0064 S12). Whether a second person must approve is the
  institution's setting, which few can read, so the dialog states both outcomes and the toast says which happened.
- A receipt number is used once, for the whole institution, even after its payment is reversed.
- Savings and cash can be chosen for dividends today, and the dialog says they stay owed until those modules exist.

## Tasks

- [x] `divideAmounts`, the rules, the schemas and their tests.
- [x] The payment page, the record's actions, the row's Reverse and the member tab's button.
- [x] The fake API's writes, scenarios and specs.
- [x] AGENTS.md and README.
- [x] `pnpm check`, the browser specs of the pages touched (the full suite on CI), one commit, screenshots.

## Review focus

- All branches selected: no payment can be posted, so each page has to say what to do.
- The same receipt sent twice (a retry) is one payment; sent for another amount it is refused.
- A member who is suspended or dormant can pay; one who is leaving can't.
- The branch changed in another tab while the form is open: refused, with everything typed kept.

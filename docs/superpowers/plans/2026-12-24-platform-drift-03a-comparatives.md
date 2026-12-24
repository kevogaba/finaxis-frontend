# Platform drift, slice 3a: a year-earlier comparison on the statements

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader can set the balance sheet or the income statement beside the same statement a year earlier (AG-24).

**Architecture:** one optional read parameter, `comparative=true`, on the two existing reads. The page keeps it in its own URL. The section table gains an optional second amount column, and `report-comparison.ts` joins the two years' lines by account.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), slice 3. Platform source: `ReportController`, `ComparativeDates` and `FinancialStatementService` at `d157449`.

## Rules

- `comparative` is on every response: the same figures a year earlier, or `null` when they weren't asked for.
- The platform chooses the earlier dates (a month's last day stays its last day). The page shows them as sent and never works them out.
- The platform leaves out an account with no figure. An account with a figure in one year only shows zero in the other.
- A window with no matching day (29 February alone) comes back with its start after its end.
- Before the books opened the earlier figures are nil, and these two statements don't say why. The page says there are none.
- An account links to its ledger for the current dates, as before.

## Tasks

- [x] Task 1: contract, service and the joined lines, test first.
- [x] Task 2: the second column in the section table and both views.
- [x] Task 3: the "Compare with" choice on both pages.
- [x] Task 4: fake API with its contract spec, and the browser spec with axe.
- [x] Task 5: gap log; `pnpm check` and the full e2e suite; screenshots.

# Platform drift, slice 3b: the cash flow statement and changes in equity

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader can open the cash flow statement and the statement of changes in equity over a fiscal period or a window, beside a year earlier if wanted.

**Architecture:** two reads in the reports module with their own contract file (`classified-contract.ts`), two pages that share one loader (`classified-statement-page.tsx`), and one plain figures table that both views use.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), slice 3. Platform source: `ClassifiedStatementController`, `ClassifiedStatementService`, `CashFlowPolicy` and `ChangesInEquityPolicy` at `d157449`.

## Rules

- The figures come from the pack's reporting lines, not from accounts, so a line links to no ledger.
- An inflow of cash is positive; equity is credit positive. Signs are shown as sent.
- The platform refuses the whole statement while any account it needs has no line. The page says so and links to the unclassified accounts for a reader who may see the chart.
- `covers_from` and `books_opened_on` say when the opening balances fall inside or after the window; the page explains it for each year.
- The language choice shows only for a reader who can read the pack's languages and only when there are two or more. Otherwise nothing is sent and the platform uses the pack's default.
- Both years use the accounts' current lines, and the page says so when comparing.

## Tasks

- [x] Task 1: contract and service, test first.
- [x] Task 2: refusal sentences and the coverage note.
- [x] Task 3: the figures table and both views.
- [x] Task 4: both pages, their loading states, the hub's links and the fiscal period's.
- [x] Task 5: fake API with its contract spec, and the browser spec with axe.
- [x] Task 6: gap log, AGENTS and README; `pnpm check` and the full e2e suite; screenshots.

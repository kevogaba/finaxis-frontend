# Accounting module: plan index

Spec: [`../specs/2026-12-16-accounting-module-design.md`](../specs/2026-12-16-accounting-module-design.md)
(approved 2026-12-16). Gaps: [`../../backend-accounting-gaps.md`](../../backend-accounting-gaps.md).
Contract (grows per slice): `../specs/2026-12-16-accounting-api-contract.md`.

Each slice ships on its own: contract capture, fake API, pages, unit, component and e2e tests, and
`pnpm check` plus `pnpm test:e2e` clean. A slice's plan is written **after** the previous slice
merges and after its own contract capture (its first task), so no plan guesses a wire field.

| #   | Slice                                                                                 | Plan                                                                                             | Depends on |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------- |
| 1   | Foundation: workspace, nav, gating, cursor kit, money/date helpers, fake-API scaffold | [`2026-12-16-accounting-01-foundation.md`](2026-12-16-accounting-01-foundation.md)               | none       |
| 2   | Chart of accounts                                                                     | [`2026-12-16-accounting-02-chart-of-accounts.md`](2026-12-16-accounting-02-chart-of-accounts.md) | 1          |
| 3   | Fiscal calendar and period close                                                      | [`2026-12-16-accounting-03-fiscal-calendar.md`](2026-12-16-accounting-03-fiscal-calendar.md)     | 1          |
| 4   | Manual journals and the Accounting approvals area                                     | [`2026-12-16-accounting-04-manual-journals.md`](2026-12-16-accounting-04-manual-journals.md)     | 1, 2, 3    |
| 5   | Posted journals, lineage, reversal                                                    | [`2026-12-16-accounting-05-posted-journals.md`](2026-12-16-accounting-05-posted-journals.md)     | 1, 4       |
| 6   | Reports (read side)                                                                   | [`2026-12-16-accounting-06-reports.md`](2026-12-16-accounting-06-reports.md)                     | 1, 3       |

Owner decision (2026-12-16): the approvals area is built with what the backend can list today
(manual journals by status; accounts and close requests from their own records, AG-2 and AG-3;
exchange rates and tolerances are listable by status but join the area with their later-release slice,
slice 4 ruling R13) and widens when the platform adds filters or counts.

Later releases (posting rules, exchange rates and tolerances, FX revaluation, report export, and what the
platform has added since) are planned in
[`2026-12-23-accounting-completion-00-index.md`](2026-12-23-accounting-completion-00-index.md).
Reconciliation and rebuilds stay unplanned until a product module supplies a sub-ledger.

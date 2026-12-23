# FX revaluation: Implementation Plan (5)

**Goal:** Someone closing a period sees which foreign-currency balances need restating, runs the revaluation, and can open what each run posted.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 5.

## Global Constraints

- The index's constraints apply.
- Every route is checked tenant-wide. A run needs `fx_revaluation.run` and the three views paired with it.
- A run has no second person, no reason and no undo, so the preview comes first and the dialog says so.
- The sign of an adjustment is always in words: gain or loss.

## Tasks

1. **Contract, query and rules** (`modules/accounting/fx-revaluations`): the preview, run and detail schemas, where a period stands, and why a run is blocked.
2. **Preview** (`/accounting/fx-revaluations/periods/[periodId]`): the balances, the missing closing rates with a link to propose each one, and Run revaluation. It is the twentieth exception named in `AGENTS.md`, because the platform answers it whole.
3. **Runs** (`/accounting/fx-revaluations`) and **one run** (`/accounting/fx-revaluations/[runId]`): paged, with a link to each posted journal.
4. **Ways in:** a navigation entry, a button on the period's record, and close refusals that say where to go.
5. **Fake API and tests:** `e2e/fake-api/fx-revaluation.mts` and its routes, four scenarios, a fake-API spec and a browser spec.

## Review Focus

1. A missing closing rate comes before everything else, because the platform's count leaves those balances out.
2. Running twice posts once: the second preview says there is nothing to adjust.
3. No account with the FX revaluation designation: the dialog says what to set up and stays open.
4. A closed period, or one that hasn't ended, shows why the run is blocked.

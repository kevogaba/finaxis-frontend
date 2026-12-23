# Accounting completion: plan index

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement each slice's plan task by task. Read this index first: its
> constraints apply to every slice.

**Goal:** Bring the frontend level with the platform's accounting module at `643be2c`, except
reconciliation.

**Architecture:** Each slice extends the existing accounting workspace: hand-written snake_case schemas,
server-rendered reads, Server Action mutations, and a fake API that mirrors the platform. No new
packages and no new patterns unless a slice's plan says why.

**Tech Stack:** Next.js 16 (App Router), TypeScript, MUI 9, Tailwind (layout only), zod, React Hook Form,
Vitest, Playwright and axe.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract:
[`2026-12-16-accounting-api-contract.md`](../specs/2026-12-16-accounting-api-contract.md). Earlier slices:
[`2026-12-16-accounting-00-index.md`](2026-12-16-accounting-00-index.md).

## Slices

| #   | Slice                                                | Routes | Depends on | Plan                                                                                                                     | Status  |
| --- | ---------------------------------------------------- | -----: | ---------- | ------------------------------------------------------------------------------------------------------------------------ | ------- |
| 1   | Catch-up of shipped screens                          |      0 | none       | [1a](2026-12-23-accounting-completion-01a-catch-up.md), [1b](2026-12-23-accounting-completion-01b-settlement-lines.md)   | Built   |
| 2   | Year-end close                                       |      1 | 1          | [2](2026-12-23-accounting-completion-02-year-end-close.md)                                                               | Built   |
| 3   | Opening balances                                     |     13 | 1          | [3a](2026-12-23-accounting-completion-03a-opening-balances.md), [3b](2026-12-23-accounting-completion-03b-csv-import.md) | Built   |
| 4   | Exchange rates and tolerances                        |     13 | 1          | [4a](2026-12-23-accounting-completion-04a-exchange-rates.md), [4b](2026-12-23-accounting-completion-04b-tolerances.md)   | Built   |
| 5   | FX revaluation                                       |      4 | 1, 4       | [5](2026-12-23-accounting-completion-05-fx-revaluation.md)                                                               | Built   |
| 6   | Trial balance export, account balance, balance watch |      8 | 1          | [6](2026-12-23-accounting-completion-06-export-and-balance-watch.md)                                                     | Built   |
| 7   | Account mapping sets, then posting rules             |     24 | 1          | [7a](2026-12-23-accounting-completion-07a-mapping-sets.md), [7b](2026-12-23-accounting-completion-07b-posting-rules.md)  | Built   |
| 8   | Account classification to reporting lines            |      5 | 1          | [8](2026-12-23-accounting-completion-08-account-classification.md)                                                       | Built   |
| 9   | Final catch-up to the platform's latest commit       |      – | 1 to 8     | none needed                                                                                                              | Checked |

Each slice's plan is written just before the slice starts, after its contract capture, so no plan
guesses a field. Slices 3, 4 and 7 may split into several plans and pull requests.

## What each slice delivers

### 1. Catch-up of shipped screens

- Fixes D1 to D11 of the gap review, test first.
- Refreshes the contract's chart, period, journal, reversal and report sections to `643be2c`.
- **Done when:** someone can create a retained-earnings account; editing a draft journal keeps its
  settlement flag; no refusal listed in the review shows a generic message; the fake API has 121
  permission codes.

### 2. Year-end close

- A preview on the fiscal year's record: the accounts to clear and the profit or loss per branch, and
  whether a retained-earnings account is set.
- The final period's close dialog says that it closes the year and posts closing journals.
- The trial balance offers a view before closing journals.
- Help on the account form for the shape each designation needs.
- **Done when:** a year can be previewed, closed and reopened in the right order, and each refusal says
  what to do next.

### 3. Opening balances

- A list and a batch record, with status, totals, lines and the posted journals.
- Preparing a draft: CSV import with errors by row, a template to download, and an editable table for
  corrections.
- Submit, approve, reject, cancel, cancel a stranded draft, and reverse, each limited to the right
  people.
- The page explains before anyone starts that control accounts can't be opened yet, and that a batch
  must come before any other journal.
- **To settle in its plan:** the platform replaces every line on each save, so 2,000 lines need a table
  that pages in the browser and sends one save. It needs a named exception in `AGENTS.md`.
- **Done when:** a balanced batch without control accounts goes from file to posted journals, by two
  people.

### 4. Exchange rates and tolerances

- Rates: a filtered list, proposing up to 100 at once, approve, reject and withdraw.
- Tolerances: the same, and retire.
- Both join the Accounting approvals area.
- Manual journals explain a rate refused by the tolerance.
- **To settle in its plan:** one pull request or two.
- **Done when:** a closing rate can be proposed by one person and approved by another.

### 5. FX revaluation and settlement lines

- A preview for a period that names missing closing rates and links to slice 4, then the run, and its
  history.
- The period close's revaluation refusals link here.
- A control on manual journal lines to settle a foreign balance at its carrying value, offered only
  where the platform allows it.
- **Done when:** a period with foreign balances can be revalued and closed without leaving the app.

### 6. Trial balance export, account balance, balance watch

- A CSV download from the trial balance, following the audit log's export route.
- The current balance on the account record, for people who can read reports.
- The suspense or clearing tag on the account form, and thresholds with propose, approve, reject and
  withdraw. The page says that breaches go to the platform's monitoring and aren't listed here.
- **Done when:** all three work, each with its own permission.

### 7. Account mapping sets, then posting rules

- Mapping sets first: list, record, a form for the 18 account roles, and the approval steps.
- Then rules and their versions: list, record, a form for the legs, preview, dry run, and the approval
  steps.
- The page says that rules take effect when product modules start using them.
- **Done when:** a rule version that uses roles can be written, tested against a mapping set and
  approved by a second person.

### 8. Account classification

- The account record shows the reporting lines an account sits on, and lets someone with
  `gl_account.update` choose them: one line per scheme and return form.
- A list of the postable accounts that still lack a line.
- Submitting or approving an account that lacks a scheme its regulatory pack requires says so.
- **Done when:** an account can be classified and reclassified, and an institution whose pack has no
  reporting lines yet is told so. No pack has any at the pin.

### 9. Final catch-up

- Compare the platform's latest `main` with `643be2c`, using the gap review's method.
- Fix drift in shipped screens. New features become a new review, not extra scope here.
- **Result, 23 December 2026:** the platform's `main` is still `643be2c`, so there is no drift to fix.

## Global constraints

- `AGENTS.md` applies in full. The points below are the ones these slices are most likely to break.
- **Pin.** Contract and fake API mirror platform `643be2c`, never a later commit.
- **Contract first.** A slice's first task captures its routes, fields, rules and problem codes from
  platform source. Section G of the contract is field names only, so it isn't enough to build from.
- **Money and dates.** Amounts and rates stay decimal strings through `lib/accounting`; never `Number`.
  Dates are `dd-MM-yyyy`.
- **Permissions.** Gate with `canTenantWide` or `canAllTenantWide` and `withViews`, except the trial
  balance export and account balance, which the platform also allows for one branch.
- **Second person.** Hide or disable an action the platform refuses to the same person where the record
  says who acted. Always name the refusal.
- **Reasons.** At most 500 characters, asked for only where the platform needs one.
- **Lists.** Server-paginated, with state in the URL. Any exception is named in `AGENTS.md`.
- **Gaps.** Record a missing platform field or filter in `docs/backend-accounting-gaps.md`, from AG-28.
  Don't work around it silently.
- **Done.** `pnpm check` and `pnpm test:e2e` are clean, pages pass axe in light and dark at desktop and
  375 px, and the documents are updated in the same change.

## Delivery

- The owner asked for stacked pull requests, one step at a time, and autonomous work that follows the
  recommendations and records each choice in the [decision log](../specs/2026-12-23-accounting-completion-decisions.md).
- One pull request per plan, one conventional commit each. Each branch starts from the one before it.
- Branches are `claude/vibrant-lamport-6bgnvo-<plan>-<name>`; the documents are on
  `claude/vibrant-lamport-6bgnvo`. Merge from the bottom up.
- Update the status table above in the pull request that delivers each slice.

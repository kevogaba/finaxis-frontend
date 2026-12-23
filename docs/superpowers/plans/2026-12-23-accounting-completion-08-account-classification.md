# Account classification: Implementation Plan (8)

**Goal:** An accountant can say which statement and return lines an account belongs to, and can find the accounts that still lack one.

**Spec:** [the index](2026-12-23-accounting-completion-00-index.md), slice 8. Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 11.

## Global Constraints

- The index's constraints apply. This slice mirrors platform `643be2c`.
- Reads need `gl_account.view` and saves `gl_account.update` with its views, tenant-wide.
- The platform decides which lines are required. The app shows it and doesn't enforce it before the save.

## Tasks

1. **Contract, rules and service** (`modules/accounting/classification`): the wire schemas, which scheme takes which class, and the picker's options (at most 1,000 lines, saying so when there are more).
2. **The account's card and form** (`/accounting/accounts/[accountId]/reporting-lines`): one field for each statement or return. A save sends every line, after checking that nobody changed them since the page opened.
3. **Unclassified accounts** (`/accounting/accounts/unclassified`): paginated, with a scheme filter in the URL.
4. **Refusals:** submitting or approving an account without a required line says so and where to add it.
5. **Fake API and tests:** the five routes, two scenarios, a fake-API spec and a browser spec.

## Review Focus

1. A line that left the pack is shown as no longer in force, and saving drops it.
2. A retry after an unknown outcome succeeds, although the stored set already changed.
3. A pack with no lines, and no pack at all, each say why there is nothing to choose.
4. A draft can be saved without a required line, an active account can't.

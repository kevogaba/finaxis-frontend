# Catch-up of shipped accounting screens: Implementation Plan (1a)

**Goal:** Shipped accounting screens know the platform's designations, journal types, permissions and refusals at `16e5e4f`.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md), D1 and D3 to D11. Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 1. D2 is plan 1b.

## Global Constraints

- The index's constraints apply. No new screens and no new routes.
- A message never sends someone to a screen that doesn't exist yet.
- Permission lines are appended to the fake catalogue (its ids come from line order).

## Tasks

1. **Reference data and labels** (`modules/accounting/reference-data.ts`, `modules/administration/business-date/readiness-rules.ts`): three designations, two journal types, one readiness check. The enum tests pin the platform's order.
2. **Refusals:** `reversalState` refuses `CLOSING` and `OPENING` right after `REVERSAL`, as the platform orders it; `reversal-actions.ts`, `fiscal-actions.ts` and `chart-actions.ts` name every new code. A table test per action covers each code.
3. **Permissions** (`auth/permission-views.ts`, `e2e/fake-api/catalogue.mts`): six pairs, eight codes, 121 in total.
4. **Fake API:** accepts the five designations and enforces their shapes; refuses to reverse closing and opening journals; returns the reversal's `journals`; reports the eighth readiness check.
5. **Balance sheet:** current earnings reads as profit not yet closed to retained earnings.
6. **E2E:** create a retained-earnings account through the form; a wrong shape shows the designation error.

## Review Focus

1. A retained-earnings account on the wrong class: the error lands on Designation and says what to check.
2. A closing journal that is also on another branch: the closing refusal wins over "select that branch".
3. A reopened period in a closed year: the message says which period to reopen first.

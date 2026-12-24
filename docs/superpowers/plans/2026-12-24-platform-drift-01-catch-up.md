# Platform drift catch-up: Implementation Plan (slice 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task.

**Goal:** Every shipped screen agrees with the platform at `d157449`, before any new screen is built.

**Architecture:** Additions to existing tables of codes, labels and rules, plus one filter on the reporting line form. No new route, page or component.

**Tech Stack:** Next.js 16, TypeScript, zod, Vitest, Playwright, the fake API in `e2e/fake-api`.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), D1 to D9 and D11 to D13. D10 is slice 6.

## Global Constraints

- Test first: each task's tests fail for the stated reason before its code changes.
- A message never sends someone to a screen that doesn't exist yet. The appropriation screens are slice 4, so D2 and D3 name the act and not a page.
- Permission lines are appended to the fake catalogue, because its ids come from line order.
- `pnpm check` and `pnpm test:e2e` are clean at the end.

## Tasks

### Task 0: staff number (D1), done in the pull request below

- [x] `user-contract.ts` reads `staff_number` as `staffNumber` and ignores `member_number`; the card says "Staff no."; the fake API sends both names, as the platform does for one release.

### Task 1: appropriation journals and the statutory reserve (D2 to D6)

**Files:** `modules/accounting/reference-data.ts`, `posted-journals/posted-rules.ts` and its reversal action, `fiscal/fiscal-actions.ts`, `chart/chart-actions.ts`, `journals/account-options.ts`, `journals/journal-actions.ts`, `posting-rules/leg-accounts.ts`, `posting-rules/posting-rule-failures.ts`, their tests, and the fake API's `gl-accounts.mts`.

- [x] Tests: `JOURNAL_ENTRY_TYPES` ends with `APPROPRIATION` ("Surplus appropriation"); `DESIGNATIONS` has `STATUTORY_RESERVE` ("Statutory reserve") after `RETAINED_EARNINGS`, with help that names every condition (postable equity, organisation currency, manual posting off, not contra or control).
- [x] Tests: `reversalState` is closed with a note for `APPROPRIATION`, ahead of the branch note; `isJournalPostable` is false for `RETAINED_EARNINGS` and `STATUTORY_RESERVE`; `canHoldLeg` is false for both.
- [x] Tests: a table row for each refusal: `fiscal_year_appropriated` on reopen, `appropriation_journal_not_reversible` on reversal, `statutory_reserve_account_in_use` on deactivation, and `retained_earnings_account_restricted` and `statutory_reserve_account_restricted` on a manual journal's lines and a posting rule.
- [x] Watch them fail, add the entries, watch them pass.
- [x] Fake API: accept `STATUTORY_RESERVE` and enforce its shape. The reversal refusal joins it in slice 4, with the first appropriation journal.

### Task 2: permissions (D7)

**Files:** `auth/permission-views.ts`, `e2e/fake-api/catalogue.mts`, `e2e/fake-api-roles.spec.ts`.

- [x] Change the counts to 134 codes and 133 `ACTIVE`, and watch the spec fail.
- [x] Append the 13 codes with the names, risks and scopes of V73, V74, V76, V77 and V79, and add the nine pairs from the review. The existing spec holds the map to the catalogue.

### Task 3: small corrections (D8, D9, D11 to D13)

**Files:** `modules/administration/users/user-rules.ts`, `modules/accounting/classification/classification-rules.ts` and `classification-actions.ts`, `lib/api/problem.ts`, `modules/administration/audit/audit-vocabulary.ts`, `docs/backend-accounting-gaps.md`, their tests, and the fake API's classification route.

- [x] D8: an `IN_PROGRESS` invitation that carries a code shows it as "Last error"; without one it shows no such line. `FAILED` keeps "Reason".
- [x] D9: `classificationFields` offers an equity account no line whose section is `CASH`. The refusal's message covers both causes. A held cash line stays visible, so it can be cleared.
- [x] D11: the code `service_unavailable` reads as temporarily unavailable, try again shortly.
- [x] D12: `user.keycloak_invitation_email` is labelled "Identity invitation email", because the platform records it only when the send fails.
- [x] D13: AG-24 and AG-57 say the platform resolved them. AG-24 is adopted in slice 3.

### Task 4: verify

- [x] E2E: create a statutory reserve account through the form; with manual posting on, the designation shows the error.
- [x] `pnpm check` and `pnpm test:e2e`, then mark the review's D rows done.

## Review Focus

1. An appropriation journal on another branch: its own refusal wins over "select that branch".
2. A draft journal that already names retained earnings: the line shows the account as unavailable, not blank.
3. An `IN_PROGRESS` invitation with an error code this version doesn't know: plain words, never the raw code.
4. An equity account that already holds a cash line: it stays visible and can be cleared.
5. A role with a mutation from the 13 new codes but not its view: the missing view is reported.

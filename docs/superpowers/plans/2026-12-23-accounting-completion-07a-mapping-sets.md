# Account mapping sets: Implementation Plan (7a)

**Goal:** An accountant can say which account plays each role, have it approved by someone else, and replace it with a new set when it must change.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 9.

## Global Constraints

- The index's constraints apply.
- The 18 roles are written in the frontend with their platform rules, because no route serves them (AG-53). A unit test pins the table.
- An approved set never shows an edit action. Every screen that shows one says that a change means a new set.

## Tasks

1. **Module** (`modules/accounting/mapping-sets`): roles, wire schemas, list query, action rules, form schema, reads and Server Actions with a named message for each refusal.
2. **Pages** (`/accounting/mapping-sets`): the paginated list with the status filter, the record with all 18 roles, create, copy to a new set, and edit a draft. The account picker reuses the chart index (at most 500 accounts, saying so when the chart has more).
3. **Actions:** submit, approve, return, cancel and retire. The approval dialog lists the roles with no account, and the action reads the set again first.
4. **Navigation, permissions and capabilities:** "Account mapping", under `account_mapping.view`.
5. **Fake API:** the ten routes with the platform's refusal order, and the chart's refusal to deactivate an account an approved set uses.
6. **Tests:** unit, fake-API and browser specs, with keyboard use and axe in light and dark, desktop and 375 px.

## Review Focus

1. The role table matches the platform's classes and control-account rule.
2. The approval warning names every role with no account, and approving stays possible.
3. A set changed since the page loaded isn't approved.
4. A saved account that no longer fits its role stays visible in the form and must be replaced.

# Posting rules: Implementation Plan (7b and 7c)

**Goal:** An accountant can say which accounts a business event debits and credits, from which day, have it approved by someone else, and see what it would post.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 10.

The work is two requests, because one would be too large to review: 7b holds the rules, their versions and the lifecycle, and 7c the preview and the dry run.

## Global Constraints

- The index's constraints apply.
- Status and "in force" are two things on every screen: the status says how far a version got, its dates against the business date say when it answers.
- Every page that could be mistaken for live posting says that nothing posts through the rules until the product modules use them.
- Event codes, product classes and amount codes are free text, checked by the platform's patterns only (AG-55).

## Tasks (7b)

1. **Module** (`modules/accounting/posting-rules`): wire schemas, list query, date windows, the shape of a set of legs, form schemas, reads, action rules, and Server Actions with a named message for each refusal.
2. **Pages** (`/accounting/posting-rules`): the keyset list with the event filter, the rule with its versions, the version with its legs, create a rule, create a version (blank or from another version's legs), and edit a draft.
3. **Submit** on its own page: one sample amount for each amount the legs use, a rate for a foreign currency, and an optional approved mapping set.
4. **Approve, return, cancel, retire** in dialogs. Approving reads the version again first, and says what it replaces and which roles need a mapping set.
5. **Navigation, permissions and capabilities:** "Posting rules", under `posting_rule.view`.
6. **Fake API:** the rule and version routes with the platform's refusal order, and the arithmetic of a set of legs (`e2e/fake-api/rule-engine.mts`).
7. **Tests:** unit, fake-API and browser specs, with keyboard use and axe in light and dark, desktop and 375 px.

## Tasks (7c)

1. **Preview** a version, in any status, from its record.
2. **Dry run** an event on a date: the platform picks the rule and the version.
3. Both can use a chosen approved mapping set and foreign amounts, and show the first defect in plain words.

## Review Focus

1. The shape checks match `PostingRulePolicy`, and warn on a draft without blocking a save.
2. A replaced version whose last day has not passed shows as in force.
3. The approval dialog names a start date the platform would refuse.
4. A version changed since the page loaded isn't approved.

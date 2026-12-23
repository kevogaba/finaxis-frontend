# Settlement lines on manual journals: Implementation Plan (1b)

**Goal:** A manual journal line can settle a foreign balance at its carrying value, and editing a draft never loses that choice.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md), D2. Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 2.

## Global Constraints

- The index's constraints apply.
- The response field is required in the wire schema. An edit replaces every line, so a missing flag must fail loudly instead of reading as off.

## Tasks

1. **Contract, form and actions** (`modules/accounting/journals`): read, hold and send `settles_at_carrying`; name the four new refusals.
2. **Lines step:** a checkbox on a line whose account is foreign and monetary. Choosing another account clears it. A saved flag always shows, so it can be cleared.
3. **Lines table:** the record, the review step and the revisions say "Settles at the carrying value".
4. **Fake API:** keeps the flag and applies the platform's three checks on save. One seeded income account holds the realised FX designation.
5. **E2E:** save a flagged line, edit the title, and the flag is still there.

## Review Focus

1. Editing only the title of a draft with a flagged line keeps the flag.
2. Changing a flagged line to another account clears it.
3. Two flagged lines on one account are refused with a sentence about combining them.

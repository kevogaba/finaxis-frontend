# Opening balances: Implementation Plan (3a)

**Goal:** An organisation can enter its balances from an earlier system in a table, have a second person approve them, and reverse the whole batch while nothing else has been posted.

**Spec:** [the index](2026-12-23-accounting-completion-00-index.md), slice 3. Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 3. CSV import and the approvals queue are plan 3b.

## Global Constraints

- The index's constraints apply.
- A save replaces every line, so the editor opens only on a complete read of one version, and never on part of one.
- Row problems arrive as text. Known codes and row numbers are parsed strictly; anything else falls back to a general sentence. Backend text is never shown.

## Tasks

1. **Contract, queries and service** (`modules/accounting/opening-balances`): batch and line schemas, the list's URL state, and `readAllOpeningLines`, which reads the batch before and after its pages and refuses a changed version, a missing line or a repeated one.
2. **Rules and refusals:** who may do what, with the reason a button is off; a sentence for every refusal; `lib/accounting/row-problems.ts` for the row text.
3. **List and record:** the status filter, the totals, the paged lines with account and branch names, the rejection reason, and the journals the batch posted.
4. **Table editor** (`/accounting/opening-balances/{id}/lines`): 25 lines at a time in the browser, totals and difference by exact decimals, foreign lines with a rate, and problems listed with a way to each line.
5. **Decisions:** submit, approve, reject, cancel, cancel an abandoned draft and reverse. Submit and approve read the batch again first and stop if it changed since the page loaded.
6. **Posted journals:** an opening journal points to Opening balances.
7. **Fake API and E2E:** every route but the import, with the platform's order of checks.

## Review Focus

1. A failed page, or a version that moves during the read, never opens the editor.
2. Saving with 131 lines after changing one sends all 131.
3. The maker can't approve, the approver can't reverse, and each says why.
4. A refused save keeps what was typed.

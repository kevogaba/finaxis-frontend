# Opening balances from a CSV file, and their approvals: Implementation Plan (3b)

**Goal:** A maker can load up to 2,000 opening balances from a spreadsheet and see which rows to correct, and an approver finds the batch in the approvals area.

**Spec:** [the index](2026-12-23-accounting-completion-00-index.md), slice 3. Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 3.6. Builds on [plan 3a](2026-12-23-accounting-completion-03a-opening-balances.md).

## Global Constraints

- The index's constraints apply.
- The platform validates the file. The browser checks only its size, encoding and header, and changes nothing in it.
- Row numbers are the ones a spreadsheet shows: the header is row 1.

## Tasks

1. **Browser checks** (`opening-csv.ts`): the exact header, 524,288 characters, the body limit in bytes, unreadable characters, and semicolons named as such.
2. **Import action:** sends the text as JSON, so a form can't rewrite its line breaks, and returns the refused rows.
3. **Import page** (`/accounting/opening-balances/{id}/import`): choose a file, download the template, say that every line is replaced, list the refused rows, and describe the columns.
4. **Approvals:** the batch waiting for approval, for people who can approve opening balances, on the page and in the navigation.
5. **Fake API and E2E:** the import route with the platform's parser and its two phases.

## Review Focus

1. The text reaches the platform exactly as the file holds it.
2. Choosing a corrected file with the same name is a new request; retrying the same one replays.
3. A refused import leaves the draft's lines as they were.

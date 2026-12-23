# Year-end close: Implementation Plan (2)

**Goal:** Someone closing the books sees that closing the last period closes the year, what that will post, and the books before and after.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 3.

## Global Constraints

- The index's constraints apply.
- There is no "close the year" action. The year closes with its last period, so the wording lives in the existing close, request and reopen dialogs.
- The preview is an estimate. It never says that the close will succeed.

## Tasks

1. **Contract and rules** (`modules/accounting/fiscal`): read the close preview, and tell the last period from the others by its end date.
2. **Year record:** a Year-end close card. It previews a divided year that is under way, and links to the journals and the trial balance before closing once the year is closed.
3. **Period record and dialogs:** say that the last period closes the year. Drop "close before the period ends" there, because the platform ignores it.
4. **Trial balance:** a filter that leaves the closing journals out, kept in the URL.
5. **Chart of accounts:** say what each designation needs, so the retained earnings account can be set up.
6. **Fake API:** the preview, the closing journals, the reopen order, and a scenario one step from the year end.
7. **E2E:** preview, close December, compare the books before and after, and see November refuse to reopen.

## Review Focus

1. A year with no retained earnings account warns before anyone tries to close it.
2. A loss reads as a loss, in words, not as a negative number.
3. Reopening the last period says that the closing journals stay.

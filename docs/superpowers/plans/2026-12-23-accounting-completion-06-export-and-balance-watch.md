# Trial balance export and balance watch: Implementation Plan (6)

**Goal:** An accountant can download the trial balance, and can see when a suspense or clearing account holds more than the institution allows.

**Spec:** [`2026-12-23-accounting-gap-review.md`](../specs/2026-12-23-accounting-gap-review.md). Contract: [`2026-12-23-accounting-completion-contract.md`](../specs/2026-12-23-accounting-completion-contract.md), section 6.

## Global Constraints

- The index's constraints apply.
- The export needs `accounting_report.export` with its view, at the branch or tenant-wide. Thresholds are read with `gl_account.view`, tenant-wide.
- A second person approves a threshold. Tagging an account takes effect at once.

## Tasks

1. **Export** (`app/api/tenant/accounting/trial-balance/export`): the audit export's proxy and download, moved to `lib/api/csv-proxy.ts` and `lib/download-file.ts` and shared. The button says when the file holds closing journals that the page leaves out.
2. **The tag:** Balance watch on the account's form and record, also on an active account.
3. **Thresholds** (`/accounting/accounts/balance-watch`): the list, propose, and a record with approve, reject and withdraw.
4. **The comparison:** the account record's Balance card says whether a watched account is over the threshold in force.
5. **Fake API and tests:** both routes, three scenarios, a fake-API spec and a browser spec.

The account's own balance was already on its record, so nothing was left to build for it.

## Review Focus

1. A balance equal to the threshold is not over it, and a credit balance counts the same as a debit.
2. A reader of one branch sees no comparison, because a threshold judges the balance across all branches.
3. Someone watching an account with no threshold in force is told that nothing is checked.
4. The sixth export in a minute says when to try again.

# Accounting completion: API contract (wire)

Captured from `kevogaba/finaxis-platform` source at `16e5e4f`. It adds to and, where they differ,
replaces [`2026-12-16-accounting-api-contract.md`](2026-12-16-accounting-api-contract.md) (captured at
`2e6453a`), whose notation and conventions apply. Each slice adds its own section before it is built.

## 1. Changes to routes the app already uses

### 1.1 Enums

| Enum                   | Values, in order                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `GlAccountDesignation` | `FX_ROUNDING`, `FX_REVALUATION`, `FX_REALISED`, `RETAINED_EARNINGS`, `INTER_BRANCH` |
| `JournalEntryType`     | `STANDARD`, `MANUAL`, `REVERSAL`, `REVALUATION`, `CLOSING`, `OPENING`               |

### 1.2 Designation shapes

Checked on create and on a draft's edit, before the income-and-expense currency rule. A wrong shape is
422 `accounting.gl_account_designation_invalid`. One live account holds each designation. All five need a
postable, non-control account in the functional currency, and:

| Designation                     | Class              | Manual posting | Also                                  |
| ------------------------------- | ------------------ | -------------- | ------------------------------------- |
| `FX_ROUNDING`                   | income or expense  | allowed        |                                       |
| `FX_REVALUATION`, `FX_REALISED` | income or expense  | not allowed    |                                       |
| `RETAINED_EARNINGS`             | equity             | either         | not contra                            |
| `INTER_BRANCH`                  | asset or liability | not allowed    | not contra, not monetary, not watched |

### 1.3 Fields

- **GL account** (request and response): `balance_watch` (`SUSPENSE`, `CLEARING`, nullable). Slice 6.
- **Manual journal line** (request and response): `settles_at_carrying` (bool, default `false`). Section 2.
- **Trial balance** (query): `exclude_closing_journals` (bool, default `false`). Slice 2.
- **Reversal response:** `journals` (`{journal_entry_id, entry_number, branch_id?}[]`, primary first). A
  journal posted across branches is reversed as a whole, and `reversed_journal_entry_id` is then its
  primary journal.

### 1.4 New problem codes on existing routes

All have the `accounting.` prefix.

| Route                  | Status | Code                                   | Raised when                                                          |
| ---------------------- | -----: | -------------------------------------- | -------------------------------------------------------------------- |
| Reverse a journal      |    422 | `closing_journal_not_reversible`       | a `CLOSING` journal                                                  |
| Reverse a journal      |    422 | `opening_journal_not_reversible`       | an `OPENING` journal; the whole batch is reversed instead            |
| Close, approve a close |    409 | `fiscal_year_has_open_period`          | the year's final period, while another period isn't closed or locked |
| Close, approve a close |    409 | `retained_earnings_account_missing`    | the year's final period, with no active `RETAINED_EARNINGS` account  |
| Close, approve a close |    409 | `year_end_close_scope_too_large`       | more than 2,000 accounts to clear in one branch                      |
| Reopen a period        |    409 | `fiscal_year_closed`                   | an earlier period of a year whose final period is closed or locked   |
| Reopen a period        |    409 | `fiscal_year_followed_by_closed_year`  | the final period, while a later year has a closed or locked period   |
| Create a fiscal year   |    422 | `fiscal_year_not_statutory`            | the dates don't fit the regulatory pack's financial year             |
| Deactivate an account  |    409 | `fx_realised_account_in_use`           | the `FX_REALISED` account                                            |
| Deactivate an account  |    409 | `retained_earnings_account_in_use`     | the `RETAINED_EARNINGS` account                                      |
| Deactivate an account  |    409 | `inter_branch_account_in_use`          | the `INTER_BRANCH` account                                           |
| Deactivate an account  |    409 | `gl_account_referenced_by_mapping_set` | an approved mapping set uses the account                             |

### 1.5 Permissions

Eight codes were added after the frontend's last count, all tenant scope: 121 in total, 120 active.

| Code                        | Kind     | Risk   | Needs                                     |
| --------------------------- | -------- | ------ | ----------------------------------------- |
| `account_mapping.view`      | view     | low    |                                           |
| `account_mapping.propose`   | mutation | medium | `account_mapping.view`, `gl_account.view` |
| `account_mapping.approve`   | mutation | high   | `account_mapping.view`, `gl_account.view` |
| `journal.post_inter_branch` | mutation | medium | `journal.view`                            |
| `opening_balance.view`      | view     | low    |                                           |
| `opening_balance.prepare`   | mutation | medium | `gl_account.view`, `opening_balance.view` |
| `opening_balance.approve`   | mutation | high   | `journal.view`, `opening_balance.view`    |
| `opening_balance.reverse`   | mutation | high   | `journal.view`, `opening_balance.view`    |

### 1.6 Close-of-business readiness

An eighth check, `retained_earnings_account_designated`, comes last. It is advisory and has no count.
`WARN` means a fiscal year is due to close and no active account is designated. `PASS` means either that
one is, or that no year is due.

### 1.7 Balance sheet

`current_earnings` is the profit not yet closed to retained earnings: since the last year-end close, or
since the first posting when no year has been closed.

## 2. Manual journals: `settles_at_carrying`

A flagged line settles part or all of a foreign monetary balance. The maker enters the market rate, and
the draft balances at that rate. On approval the platform posts the line at the value the books carry and
adds one line for the difference on the `FX_REALISED` account. The posted journal can therefore have more
lines, and other functional amounts, than the draft.

- Request: `settles_at_carrying` (bool, default `false`). Response: always present, on revision lines too.
- `PATCH` `lines` replaces the whole set, so leaving the flag out clears it.

Every refusal is 422 with the `accounting.` prefix. The first three are checked in this order on create,
amend, submit and approve, after the account checks and before the line's currency and rate.

| Code                             | Raised when                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `settlement_not_reducing`        | the account isn't monetary, or is in the functional currency                           |
| `settlement_lines_not_combined`  | two flagged lines are on one account                                                   |
| `fx_realised_account_missing`    | no live account holds the `FX_REALISED` designation                                    |
| `settlement_not_reducing`        | approve only: the line doesn't reduce the journal branch's balance, or is more than it |
| `settlement_carrying_value_zero` | approve only: the carried value rounds to zero                                         |

The maker can't see the realised gain or loss, or an over-settlement, before approval: the platform has no
preview for a manual journal (gap AG-28).

## 3. Year-end close

### 3.1 `GET /fiscal-years/{id}/close-preview`

Needs `fiscal_period.view` tenant-wide. No parameters.

| Field                             | Type                        | Meaning                                                        |
| --------------------------------- | --------------------------- | -------------------------------------------------------------- |
| `fiscal_year_id`                  | uuid                        | the path id                                                    |
| `as_of`                           | date                        | the year's end date, even in the future                        |
| `functional_currency_code`        | string                      | currency of `net_earnings`                                     |
| `retained_earnings_designated`    | bool                        | an active account is designated. `false` means a refused close |
| `scopes[].branch_id`              | uuid or null                | `null` is journals that name no branch, never "all branches"   |
| `scopes[].accounts_cleared`       | int                         | income and expense accounts with a balance                     |
| `scopes[].net_earnings`           | decimal                     | positive is a profit, negative a loss                          |
| `scopes[].retained_earnings_side` | `CREDIT`, `DEBIT` or `null` | `null` when the net is zero                                    |

- `scopes` is empty when nothing is left to clear, which includes a closed year.
- Balances run up to the year end, so an earlier year that was never closed is included.
- It doesn't check whether a close would succeed. Above 2,000 accounts in a scope the close is refused, but the
  preview still answers.
- Errors: 404 `fiscal_period_not_found`, 422 `functional_currency_unavailable`.

### 3.2 Closing the last period

The last period is the one that ends on the year's last day. No field marks it. Closing it, directly or by
approving a request, posts one `CLOSING` journal per scope, dated that day, then closes the period.

- The response is the plain period. It doesn't name the closing journals.
- `close_before_period_end` is ignored. The business date must be after the year's last day.
- Requesting a close checks none of this. The refusals appear on approval, and the request stays pending.
- Extra refusals (409): `fiscal_year_has_open_period`, `retained_earnings_account_missing`,
  `year_end_close_scope_too_large`.
- A closing journal can't be reversed: `closing_journal_not_reversible`.

### 3.3 Reopening

- Another period of a closed year: 409 `fiscal_year_closed`.
- The last period while a later year has a closed period: 409 `fiscal_year_followed_by_closed_year`.
- Reopening reverses nothing. Closing again posts only the difference.

### 3.4 Trial balance: `exclude_closing_journals`

A boolean, default `false`. It leaves out the closing journals dated inside the window only; those of earlier
years always count. The income statement always leaves its window's closing journals out. The balance sheet
always includes them.

# Accounting completion: API contract (wire)

Captured from `kevogaba/finaxis-platform` source at `16e5e4f`; `643be2c`, one
commit later, changes only account classification (section 11). It adds to and, where they differ,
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

| Route                  | Status | Code                                   | Raised when                                                                          |
| ---------------------- | -----: | -------------------------------------- | ------------------------------------------------------------------------------------ |
| Reverse a journal      |    422 | `closing_journal_not_reversible`       | a `CLOSING` journal                                                                  |
| Reverse a journal      |    422 | `opening_journal_not_reversible`       | an `OPENING` journal; the whole batch is reversed instead                            |
| Reverse a journal      |    422 | `module_journal_not_reversible`        | a journal of a module that reverses its own, today `shares` (`JournalReversalOwner`) |
| Close, approve a close |    409 | `fiscal_year_has_open_period`          | the year's final period, while another period isn't closed or locked                 |
| Close, approve a close |    409 | `retained_earnings_account_missing`    | the year's final period, with no active `RETAINED_EARNINGS` account                  |
| Close, approve a close |    409 | `year_end_close_scope_too_large`       | more than 2,000 accounts to clear in one branch                                      |
| Reopen a period        |    409 | `fiscal_year_closed`                   | an earlier period of a year whose final period is closed or locked                   |
| Reopen a period        |    409 | `fiscal_year_followed_by_closed_year`  | the final period, while a later year has a closed or locked period                   |
| Create a fiscal year   |    422 | `fiscal_year_not_statutory`            | the dates don't fit the regulatory pack's financial year                             |
| Deactivate an account  |    409 | `fx_realised_account_in_use`           | the `FX_REALISED` account                                                            |
| Deactivate an account  |    409 | `retained_earnings_account_in_use`     | the `RETAINED_EARNINGS` account                                                      |
| Deactivate an account  |    409 | `inter_branch_account_in_use`          | the `INTER_BRANCH` account                                                           |
| Deactivate an account  |    409 | `gl_account_referenced_by_mapping_set` | an approved mapping set uses the account                                             |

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

## 4. Opening balances

Base path `/api/v1/accounting/opening-balances`. Codes have the `accounting.` prefix unless shown. Source:
`OpeningBalanceController`, `OpeningBatchPreparationService`, `OpeningBatchPostingService`,
`OpeningBatchValidator`, `OpeningLinePolicy`, `V71`.

### 4.1 Routes

| Route                        | Permission                | Body                                         | Answers                            |
| ---------------------------- | ------------------------- | -------------------------------------------- | ---------------------------------- |
| `GET /`                      | `opening_balance.view`    | query `page`, `size`, `status`               | page of batches, newest first      |
| `GET /{id}`                  | `opening_balance.view`    |                                              | batch **with totals**              |
| `GET /{id}/lines`            | `opening_balance.view`    | query `page`, `size`                         | page of lines, by `line_number`    |
| `POST /`                     | `opening_balance.prepare` | `{opening_date?, description?}`              | `201` batch and `Location`         |
| `PATCH /{id}`                | `opening_balance.prepare` | `{row_version, opening_date?, description?}` | batch                              |
| `PUT /{id}/lines`            | `opening_balance.prepare` | `{row_version, lines}`                       | batch                              |
| `POST /{id}/import`          | `opening_balance.prepare` | `{row_version, csv}`                         | batch                              |
| `POST /{id}/submit`          | `opening_balance.prepare` | none                                         | batch, `PENDING_APPROVAL`          |
| `POST /{id}/withdraw`        | `opening_balance.prepare` | `{row_version?}`                             | batch, `DRAFT`                     |
| `GET /{id}/readiness`        | `opening_balance.view`    |                                              | `{ready, problems}`, see 4.4       |
| `POST /{id}/approve`         | `opening_balance.approve` | `{reason?}`                                  | batch, `POSTED`, with `journals`   |
| `POST /{id}/reject`          | `opening_balance.approve` | `{reason}`                                   | batch, `DRAFT`                     |
| `POST /{id}/cancel`          | `opening_balance.prepare` | `{reason?}`                                  | batch, `CANCELLED`                 |
| `POST /{id}/cancel-stranded` | `accounting_draft.cancel` | `{reason}`                                   | batch, `CANCELLED`                 |
| `POST /{id}/reverse`         | `opening_balance.reverse` | `{reason}`                                   | batch, `REVERSED`, with `journals` |

- Every permission is checked across the organisation, with its paired views. There is no session-branch
  requirement: a batch is approved and reversed from any branch.
- `size` is 1 to 100, default 25. Out of range: 422 `history_page_invalid`. An unknown `status`: 400
  `invalid_parameter`.
- Unknown body fields are refused with 400 `invalid_json`.

### 4.2 Batch and line

Batch, every key always present: `id`, `opening_date`, `description`?, `functional_currency_code`, `status`
(`DRAFT`, `PENDING_APPROVAL`, `POSTED`, `CANCELLED`, `REVERSED`), `status_reason`?, `created_by`,
`submitted_by`?, `submitted_at`?, `decided_by`?, `decided_at`?, `posting_request_id`?, `reversed_by`?,
`reversed_at`?, `reversal_posting_request_id`?, `row_version`, `total_debit`?, `total_credit`?,
`line_count`?, `journals`?.

- The totals and `line_count` are null except on `GET /{id}`. `journals` is null except in the answer to
  approve and reverse, so a later read never shows it.
- Draft, pending and posted batches are all "open": there can be one. A new one may follow a cancelled or
  reversed one.
- A rejected batch is a `DRAFT` with `decided_by` set. It keeps its lines, and `status_reason` holds the
  reason until it is submitted again.
- The reversal's reason isn't on the batch.

Line: `line_number`, `branch_id`? (null is head office), `account_id`, `currency`, `side`, `amount`,
`exchange_rate`, `functional_amount`, `subledger_item_count`?. Ids only: no codes or names.

### 4.3 Writes

- `opening_date` must be before the business date. Left out on create, it is the day before it. On `PATCH`,
  absent or null keeps a value and a blank `description` clears it. The limit is 500 characters.
- `lines` holds 1 to 2,000 lines and replaces the whole set, so lines can't be cleared. A line has
  `branch_id`?, `account_id`, `currency`, `side`, `amount` (`^\d{1,17}(\.\d{1,6})?$`), `exchange_rate`?
  (`^\d{1,10}(\.\d{1,10})?$`, needed for a foreign line) and `subledger_item_count`? (at least 1).
- `row_version` is compared only by `PATCH`, `PUT lines` and `import`; the other acts refuse the field.
- Only the maker (`created_by`) changes, submits or cancels a draft, and only the maker withdraws a batch that waits (403
  `opening_batch_not_the_maker`; 409 `opening_batch_transition_not_allowed` when it doesn't wait). Neither the maker nor the submitter
  approves or rejects. The approver doesn't reverse; the maker may.

Line rules, the first failure of each line, in this order: `account_unknown`, `account_not_postable`,
`account_restricted` (the `INTER_BRANCH` account), `branch_unknown`, `currency_mismatch`, `amount_invalid`
(zero, or too many decimals), `rate_invalid`, `amount_invalid` (over 17 digits once converted),
`rounds_to_zero`, `duplicate_account` (the account and branch of an earlier valid line). The converted
amount rounds once, half to even. An account closed to manual journals is admitted.

One bad line refuses the set: 422 `opening_lines_invalid`, with the problems only as text in `detail`:
`Row 4: account_unknown. Row 9: rate_invalid.`, at most 20, then ` and 5 more.`. The row is the line number.

### 4.4 Checks at submit and again at approve

In order: 409 `opening_currency_changed`; 409 `business_date_unavailable`; 422
`opening_date_not_before_business_date`; 409 `fiscal_period_not_found`, `fiscal_period_not_yet_open`,
`fiscal_period_closed`; 409 `opening_after_first_journal`; 422 `opening_batch_empty` (under two lines); 422
`opening_lines_invalid`; 409 `branch_not_postable`; 422 `fx_rounding_line_invalid`; 422
`opening_batch_unbalanced` (the whole batch, not each branch); 422 `journal_total_too_large`; 409
`inter_branch_account_missing` (lines on more than one branch); 422 `opening_subledger_detail_unavailable`;
422 `opening_subledger_detail_mismatch`.

`GET /{id}/readiness` answers all of these that fail now, for a `DRAFT` or a `PENDING_APPROVAL` batch (409
`opening_batch_transition_not_allowed` for any other): `problems` is `[{code, detail, line_number}]`. A line's problem has
its number and one of the line codes above, without the `accounting.` prefix. The checks from `branch_not_postable` on are
left out while a line has a problem or there are fewer than two.

No module answers for sub-ledger detail at this commit, so **every line on a control account is refused at
submit**, although it saves.

Approve posts one journal per branch, dated the opening date, with `entry_type` `OPENING`. A branch that
doesn't balance alone gets one more line, on the inter-branch account. Reversing needs the period open and
no journal other than openings and their reversals; the ordinary journal reversal refuses an opening with
422 `opening_journal_not_reversible`.

### 4.5 Other refusals

| Code                                         | HTTP | Raised by                                        |
| -------------------------------------------- | ---: | ------------------------------------------------ |
| `opening_batch_not_found`                    |  404 | every route with an id                           |
| `opening_batch_exists`                       |  409 | create                                           |
| `opening_after_first_journal`                |  409 | create, submit, approve, reverse                 |
| `functional_currency_unavailable`            |  409 | create, approve, reverse                         |
| `opening_description_too_long`               |  422 | create, `PATCH`                                  |
| `opening_batch_not_the_maker`                |  403 | `PATCH`, `PUT lines`, submit, cancel             |
| `opening_batch_not_editable`                 |  409 | the same four, when it isn't a draft             |
| `opening_batch_stale`                        |  409 | `PATCH`, `PUT lines`, or a lost concurrent write |
| `opening_batch_transition_not_allowed`       |  409 | approve, reject, cancel-stranded, reverse        |
| `opening_batch_self_approval`                |  403 | approve, reject                                  |
| `opening_batch_self_reversal`                |  403 | reverse                                          |
| `opening_reject_reason_required`             |  422 | reject                                           |
| `opening_reversal_reason_required`           |  422 | reverse                                          |
| `draft_cancel_reason_required`, `…_too_long` |  422 | cancel-stranded                                  |
| `reason_too_long`                            |  422 | approve, reject, cancel, reverse                 |

### 4.6 Import

`csv` is the file's text in the JSON body: 1 to 524,288 characters. The whole body is at most 1,048,576 bytes
(413 `request_body_too_large`, no prefix). It replaces every line, with the maker's checks of `PUT lines`.

The first row is exactly:

```
account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count
```

- A byte-order mark, CRLF and one line break at the end are accepted. Another blank row is `column_count`.
- Cells are trimmed. Codes match exactly, case included. A blank `branch_code` is the head office, a blank
  `exchange_rate` is 1 for a functional line, and a blank count is none.
- Row 1 is the header, so the first line is row 2. The refusals use the row, while later ones from submit and
  approve use the line number.

Refusals, in order:

1. 422 `opening_import_invalid` with the layout problems only, the first of each row: `header_invalid` (alone, as
   row 1), `quote_not_supported`, `column_count`, `direction_invalid`, `number_invalid` (amount or rate not
   `^[0-9]{1,17}(\.[0-9]{1,10})?$`; count not a whole number from 1 to 999,999,999).
2. 422 `opening_batch_empty` (no lines) or `opening_batch_too_large` (over 2,000).
3. 422 `opening_import_invalid` with the line rules of 4.3.

So a corrected file can be refused again for something new. The text has the form in 4.3.

## 5. Reference exchange rates

`rate` is units of the functional currency for one unit of `currency_code`. Journals are checked against
`DAILY` rates, and a revaluation uses `CLOSING` rates. Neither stands in for the other.

Everything here is checked tenant-wide. A mutation also needs `exchange_rate.view`.

| Method and path (`/api/v1/accounting`) | Permission              | Success                                                              |
| -------------------------------------- | ----------------------- | -------------------------------------------------------------------- |
| `GET /exchange-rates`                  | `exchange_rate.view`    | 200 page, newest `proposed_at` first, then `id` descending           |
| `GET /exchange-rates/{id}`             | `exchange_rate.view`    | 200 rate                                                             |
| `POST /exchange-rates`                 | `exchange_rate.propose` | 201 `{items}` in request order, no `Location`. Body `{rates}`, 1–100 |
| `POST /exchange-rates/{id}/approve`    | `exchange_rate.approve` | 200 rate, no body                                                    |
| `POST /exchange-rates/{id}/reject`     | `exchange_rate.approve` | 200 rate, body `{reason}`                                            |
| `POST /exchange-rates/{id}/withdraw`   | `exchange_rate.propose` | 200 rate, no body                                                    |

| `POST /exchange-rates/approve` | `exchange_rate.approve` | 200 `{items}` in request order. Body `{rate_ids}`, 1–100 |
| `POST /exchange-rates/reject` | `exchange_rate.approve` | 200 `{items}` in request order. Body `{rate_ids, reason}` |
| `POST /exchange-rates/{id}/revoke` | `exchange_rate.approve` | 200 rate, body `{reason}` |

There is no edit or delete. Several rates are decided all or none.

### 5.1 Query, body and response

- **Query:** `page` (from 0), `size` (default 25, at most 100), `currency_code` (`^[A-Z]{3}$`), `rate_type`,
  `status`, and `from`/`to` on `rate_date`, inclusive, `dd-MM-yyyy`. A malformed filter is 400
  `invalid_parameter`; a page out of range is 422 `accounting.history_page_invalid`; `to` before `from` is 422
  `accounting.report_range_invalid`.
- **Item:** `currency_code`, `rate_type` (`DAILY`, `CLOSING`), `rate_date`, and `rate`, a string above zero with
  at most 10 digits on each side of the point. All required. No rule limits the date.
- **Response:** `id`, `currency_code`, `functional_currency_code`, `rate_type`, `rate_date`, `rate` (always ten
  decimals), `source`, `status`, `proposed_by`, `proposed_at`, `decided_by?`, `decided_at?`, `decision_reason?`
  (only when `REJECTED`), `superseded_by_rate_id?`, `revoked_by?`, `revoked_at?`, `revocation_reason?`,
  `row_version`. A withdrawal fills `decided_by` with the proposer.
- **Statuses:** `PENDING`, then `APPROVED`, `REJECTED` or `WITHDRAWN`. Approving a rate makes the approved rate of
  the same currency, type and date `SUPERSEDED`; it keeps its own decision, and `superseded_by_rate_id` is its
  successor (null on one superseded before platform `V125`). An approved rate that is revoked is `REVOKED`, with
  nothing in its place.

### 5.2 Refusals, in the order they are checked

Propose is all or none. Past field validation (400, which names `rates[n].field`), a refusal carries no
violations and doesn't say which item failed.

| Act      | Order                                                                                                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Propose  | 400 `validation_failed`; 403 `forbidden`; 409 `functional_currency_unavailable`; per item 422 `currency_invalid` or `exchange_rate_currency_functional`; 422 `exchange_rate_batch_invalid` (a repeated item); 409 `exchange_rate_pending` |
| Approve  | 403 `forbidden`; 404 `exchange_rate_not_found`; 409 `exchange_rate_not_pending`; 403 `exchange_rate_self_approval`                                                                                                                        |
| Reject   | 403 `forbidden`; 422 `exchange_rate_reason_required` or `exchange_rate_reason_too_long` (500); then as approve                                                                                                                            |
| Withdraw | as approve, ending in 403 `exchange_rate_not_the_proposer`                                                                                                                                                                                |

- **Several at once:** 400 `validation_failed` (`rate_ids`: none, or over 100); 403 `forbidden`; for a rejection the
  reason; 422 `exchange_rate_batch_invalid` (a repeated rate); then 404 or 409 `exchange_rate_not_pending` for each
  rate, and 403 `exchange_rate_self_approval`. A refusal about one rate names it as `rate_ids[n]`.
- **Revoke:** 403 `forbidden`; 422 for the reason, as a rejection; 404; 409 `exchange_rate_not_approved`; 403
  `exchange_rate_revoker_is_approver`. The proposer may revoke.

Codes other than `forbidden` and `validation_failed` have the `accounting.` prefix. Every mutation can also
answer 409 `accounting.posting_retries_exhausted`.

## 6. Exchange rate tolerances

A tolerance says how far a journal's rate may be from the approved `DAILY` rate, and how old that rate may be.
`currency_code: null` is the default, for every foreign currency.

Everything here is checked tenant-wide. A mutation also needs `exchange_rate.view`.

| Method and path (`/api/v1/accounting`)         | Permission                        | Success                                                    |
| ---------------------------------------------- | --------------------------------- | ---------------------------------------------------------- |
| `GET /exchange-rate-tolerances`                | `exchange_rate.view`              | 200 page, newest `proposed_at` first, then `id` descending |
| `GET /exchange-rate-tolerances/{id}`           | `exchange_rate.view`              | 200 tolerance                                              |
| `POST /exchange-rate-tolerances`               | `exchange_rate_tolerance.propose` | 201 tolerance, with `Location`                             |
| `POST /exchange-rate-tolerances/{id}/approve`  | `exchange_rate_tolerance.approve` | 200 tolerance, no body                                     |
| `POST /exchange-rate-tolerances/{id}/reject`   | `exchange_rate_tolerance.approve` | 200 tolerance, body `{reason}`                             |
| `POST /exchange-rate-tolerances/{id}/withdraw` | `exchange_rate_tolerance.propose` | 200 tolerance, no body                                     |
| `POST /exchange-rate-tolerances/{id}/retire`   | `exchange_rate_tolerance.approve` | 200 tolerance, body `{reason}`                             |

### 6.1 Query, body and response

- **Query:** `page`, `size` (default 25, at most 100) and `status` only. The errors are section 5.1's.
- **Body:** `currency_code` (optional or null), `band_bps` (required, 0 to 10000) and `max_rate_age_days` (0 to
  31, 0 when it is absent). An unknown field or a wrong type is 400 `invalid_json`. A number out of range is a
  422, not a violation.
- **Response:** `id`, `currency_code?`, `band_bps`, `max_rate_age_days`, `status`, `proposed_by`, `proposed_at`,
  `decided_by?`, `decided_at?`, `decision_reason?` (only when `REJECTED`), `retired_by?`, `retired_at?`,
  `retirement_reason?` (null when its replacement retired it), `row_version`.
- **Statuses:** `PENDING`, then `APPROVED`, `REJECTED` or `WITHDRAWN`. An approved one ends as `RETIRED`, by the
  retire route or when its replacement is approved; it keeps the decision that approved it.

### 6.2 Refusals, in the order they are checked

| Act      | Order                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Propose  | 400 `validation_failed`; 403 `forbidden`; 422 `exchange_rate_tolerance_invalid`; for a named currency 409 `functional_currency_unavailable`, 422 `currency_invalid` or `exchange_rate_currency_functional`; 409 `exchange_rate_tolerance_pending` |
| Approve  | 403 `forbidden`; 404 `…_not_found`; 409 `…_not_pending`; 403 `…_self_approval`; 403 `…_retirer_is_approver` when the caller approved the one it replaces                                                                                          |
| Reject   | 403 `forbidden`; 422 `…_reason_required` or `…_reason_too_long` (500); 404; 409 `…_not_pending`; 403 `…_self_approval`                                                                                                                            |
| Withdraw | 403 `forbidden`; 404; 409 `…_not_pending`; 403 `…_not_the_proposer`                                                                                                                                                                               |
| Retire   | 403 `forbidden`; 422 for the reason, as reject; 404; 409 `…_not_approved`; 403 `…_retirer_is_approver`. The proposer may retire                                                                                                                   |

`…` stands for `exchange_rate_tolerance`. The prefix and `posting_retries_exhausted` are as in section 5.2.

### 6.3 The check

- It runs only while an approved default exists. A currency's own approved tolerance then replaces both the band
  and the age.
- The reference is the newest approved `DAILY` rate dated from the posting date less the age, up to the posting
  date. A rate exactly on the edge of the band passes.
- Ordinary and manual journals are checked. Reversals, revaluations, closing and opening journals aren't.
- A manual journal is checked when it is submitted, at its posting date or else the business date, after its
  conversions and before the rounding and balance checks; and again when it is approved. The first failing line
  answers 422 `accounting.exchange_rate_outside_tolerance` or `accounting.exchange_rate_reference_missing`,
  without naming the line, the rate or the band.

## 7. FX revaluation

| Method and path (`/api/v1/accounting`)           | Permission            | Success                                                              |
| ------------------------------------------------ | --------------------- | -------------------------------------------------------------------- |
| `GET /fx-revaluations/preview?fiscal_period_id=` | `fx_revaluation.view` | 200 preview; writes nothing                                          |
| `GET /fx-revaluations`                           | `fx_revaluation.view` | 200 page of runs, newest first; `fiscal_period_id` filter            |
| `GET /fx-revaluations/{id}`                      | `fx_revaluation.view` | 200 detail; `page` and `size` page the lines                         |
| `POST /fx-revaluations`                          | `fx_revaluation.run`  | 201 detail with every line, no `Location`; body `{fiscal_period_id}` |

There is no approval, reason or undo.

### 7.1 Responses

- **Preview:** `fiscal_period_id`, `revaluation_date` (the period's last day), `functional_currency_code`,
  `applicable`, `missing_rate_currencies`, `lines_considered`, `lines_adjusted`, `lines`. Unpaged. It works for a
  period in any status. It reports missing rates, but not the other reasons a run would be refused.
- **Run:** `id`, `fiscal_period_id`, `run_number` (from 1 for each period), `revaluation_date`,
  `functional_currency_code`, `lines_considered`, `lines_adjusted`, `journals_posted`, `created_at`, `created_by`.
- **Detail:** `{run, lines, page, page_size, total_lines}`. The paging is flat, not `ApiPage`.
- **Line:** `account_id`, `account_code` (null in a run), `branch_id` (null is the institution level, not every
  branch), `currency_code`, `foreign_balance`, `functional_balance`, `closing_rate`, `target_functional`,
  `adjustment_functional` (these three are null together when the currency has no rate) and `journal_entry_id`
  (null in the preview). Debit is positive. A positive adjustment is a gain and a negative one a loss, for assets
  and liabilities alike. The number of decimals differs between preview and run, so compare them as decimals.

`applicable: false` means that no foreign balance exists on that day, and the period can close without a run.
`lines_adjusted` leaves out balances whose rate is missing.

### 7.2 Refusals of a run, in the order they are checked

400 `validation_failed`; 403 `forbidden`; 404 `fiscal_period_not_found`; 409 `fiscal_period_not_yet_open`,
`fiscal_period_closed` or `fiscal_period_locked`; 409 `fx_revaluation_period_not_ended` (the last day itself is
allowed); 422 `functional_currency_unavailable`; 409 `fx_revaluation_closing_rate_missing`; 422
`fx_revaluation_account_missing` (only when there is something to adjust). A refusal leaves no run and no journal.

A run posts one `REVALUATION` journal for each branch with an adjustment, dated the period's last day. Each
adjusted account gets a line with a zero amount in its own currency. A repeat always records a new run and posts
only the difference. Closing the period, or approving a close request, answers 409
`fx_revaluation_closing_rate_missing` or `fx_revaluation_not_current`.

## 8. Trial balance export and balance watch

### 8.1 Export

`GET /reports/trial-balance/export` takes the trial balance's own window and `branch_id`, but not
`exclude_closing_journals`: closing journals are always in the file. It needs `accounting_report.export` and its
view, at the branch when one is named. The answer is a whole CSV file (not streamed), named
`trial-balance-<from>-<to>.csv`, with one row per account and no totals, window or branch.

Refusals: 400 `report_export_too_large` (more than 10,000 accounts), 429 `rate_limit_exceeded` (five a minute,
shared with the audit export) with `Retry-After`, and the report's own window refusals.

### 8.2 The tag

`balance_watch` on an account is `SUSPENSE`, `CLEARING` or null. Only a postable asset or liability that is not a
control account takes it, and never one designated `INTER_BRANCH`. On `PATCH`, null clears it and an absent field
keeps it. An active account may change it at once, with no second person. Refused shape: 422
`gl_account_balance_watch_invalid`.

### 8.3 Thresholds

`/balance-watch-thresholds`: list (`status`, `page`, `size`; newest proposal first), read, propose, `approve`,
`reject`, `withdraw`. Reads use `gl_account.view`; the rest `balance_watch_threshold.propose` or `.approve`.

- **Response:** `id`, `watch_kind`, `threshold_amount` (functional currency, not named), `status` (`PENDING`,
  `APPROVED`, `REJECTED`, `WITHDRAWN`, `SUPERSEDED`), `proposed_by`, `proposed_at`, `decided_by`, `decided_at`,
  `decision_reason`, `row_version`.
- **Propose:** `watch_kind` and `threshold_amount` (`^\d{1,17}(\.\d{1,6})?$`; zero is allowed).
- One pending and one approved threshold for each kind. Approving supersedes the approved one. Nothing retires it.
- An account is over when its balance across all branches, on either side, is strictly greater.

Codes (`balance_watch_threshold_…`): 404 `not_found`; 409 `pending`, `not_pending`; 422 `invalid`,
`reason_required`, `reason_too_long`; 403 `self_approval`, `not_the_proposer`.

## 9. Account mapping sets

Captured from `AccountMappingSetController`, migration `V69` and platform ADR 0061. Base path
`/api/v1/accounting/account-mapping-sets`. A set names the GL account for each account role. A posting rule
can name a role instead of an account, and the posting then names the set to look it up in.

### 9.1 Routes

| Route                                                         | Permission                      | Answer                                                     |
| ------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------- |
| `GET /?page&size&status`                                      | `account_mapping.view`          | offset page of sets, by code                               |
| `GET /{id}`                                                   | `account_mapping.view`          | the set, without its accounts                              |
| `GET /{id}/mappings?page&size`                                | `account_mapping.view`          | offset page of `{account_role, account_id}`, in role order |
| `POST /` `{code, name, description?, mappings}`               | `account_mapping.propose`       | 201, `Location`                                            |
| `PATCH /{id}` `{row_version, name?, description?, mappings?}` | `account_mapping.propose`       | 200                                                        |
| `POST /{id}/submit`, no body                                  | `account_mapping.propose`       | 200                                                        |
| `POST /{id}/approve`, no body                                 | `account_mapping.approve`       | 200                                                        |
| `POST /{id}/return` `{reason}`                                | `account_mapping.approve`       | 200, a draft again                                         |
| `POST /{id}/cancel` `{reason}`                                | either; not the author: approve | 200                                                        |
| `POST /{id}/retire` `{reason}`                                | `account_mapping.approve`       | 200                                                        |

- Every check is tenant-wide. Propose and approve are paired with `account_mapping.view` and
  `gl_account.view`. The auditor bundle holds none of the three codes.
- `size` is 25 by default and at most 100. A bad `page` or `size` is `422 accounting.history_page_invalid`;
  an unknown `status` is `400 invalid_parameter`.
- `code` matches `^[A-Z0-9][A-Z0-9_.-]{0,63}$`, can't be amended, and is unique among all sets that aren't
  cancelled. `name` is 1 to 200 characters, `description` at most 1,000. `mappings` has 1 to 18 items, one
  per role; on `PATCH` it replaces them all. A `PATCH` with only `row_version` is `400 validation_failed`.
- A reason is required (`422 accounting.mapping_set_reason_required`), at most 500 characters
  (`422 accounting.reason_too_long`).

### 9.2 A set

`{id, code, name, description?, status, status_reason?, created_by, submitted_by?, submitted_at?, decided_by?,
decided_at?, retired_by?, retired_at?, row_version}`. `status` is `DRAFT`, `PENDING_APPROVAL`, `APPROVED`,
`RETIRED` or `CANCELLED`. A return clears the two submitted fields and leaves its reason on the draft until the
next submit. `row_version` starts at 0 and rises by one on every amendment and transition, but only `PATCH`
takes it. There are no dates, no version numbers and no link between sets: any set that is approved at the
moment of posting can be used, and retiring one takes effect at once.

### 9.3 Roles

A closed list, which no route serves (AG-53). An account fits when it is active, postable, has no designation, is
of an allowed class, and isn't a control account unless the role allows one.

| Classes           | Roles (control account allowed)                         | Roles (no control account)                                         |
| ----------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| Asset             | `PRINCIPAL`, `INTEREST_RECEIVABLE`, `FEES_RECEIVABLE`   | `CASH`                                                             |
| Asset, liability  |                                                         | `SETTLEMENT`, `INTEREST_IN_SUSPENSE`, `LOSS_ALLOWANCE`, `CLEARING` |
| Liability         | `MEMBER_DEPOSITS`, `INTEREST_PAYABLE`, `MEMBER_PAYABLE` | `TAX_PAYABLE`                                                      |
| Equity            |                                                         | `DIVIDEND_RESERVE`                                                 |
| Equity, liability | `SHARE_CAPITAL`                                         |                                                                    |
| Income            |                                                         | `INTEREST_INCOME`, `FEES`, `PENALTY_INCOME`, `RECOVERY_INCOME`     |
| Expense           |                                                         | `INTEREST_EXPENSE`, `IMPAIRMENT_EXPENSE`                           |

### 9.4 Checks, first failure wins

| Act     | Order                                                                                                                                              |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| create  | permission, text, a role twice (`mapping_set_invalid`), accounts (`mapping_account_invalid`), code (`mapping_set_duplicate`)                       |
| amend   | permission, text, accounts, 404, draft (`mapping_set_transition_not_allowed`), author (`mapping_set_not_the_maker`), version (`mapping_set_stale`) |
| submit  | permission, 404, state, author, accounts, posting rules                                                                                            |
| approve | permission, 404, state, second person (`mapping_set_self_approval`), accounts, posting rules                                                       |
| return  | permission, reason, 404, state; no second-person check                                                                                             |
| cancel  | either permission, reason, 404, approve code when not the author (`forbidden`), state                                                              |
| retire  | permission, reason, 404, state, not the approver (`mapping_set_retirer_is_approver`)                                                               |

All codes have the `accounting.` prefix except `forbidden`. `mapping_set_not_found` is 404, the three person
rules are 403, `mapping_set_invalid` and `mapping_account_invalid` are 422, the rest are 409.

The posting-rule check covers each approved rule version still governing the business date or later, and only
when the set maps **every** role that version names: `409 mapping_set_shape_conflict`. **A set that lacks a role is
approved without a word**, and the gap shows later as `mapping_role_missing` on a posting. Retiring doesn't check
use. An account in an approved set can't be deactivated: `409 gl_account_referenced_by_mapping_set`.

## 10. Posting rules

Captured from `PostingRuleController`, `PostingRuleVersionController`, `PostingRulePolicy`, `ExchangeRulePolicy`
and migrations `V8`, `V17`, `V55`, `V57` and `V69`. Base paths `/api/v1/accounting/posting-rules` (R) and
`/api/v1/accounting/posting-rule-versions` (V). A rule answers one business event; its versions hold the legs, from a
date. No product module uses the rules yet, and the engine's own journals never do.

### 10.1 Routes

| Route                                                                                        | Permission                      | Answer                             |
| -------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------- |
| `GET R?cursor&size&event_code`                                                               | `posting_rule.view`             | keyset page of rules, by code      |
| `GET R/{id}`                                                                                 | `posting_rule.view`             | the rule                           |
| `GET R/{id}/versions?cursor&size`                                                            | `posting_rule.view`             | keyset page, newest first, no legs |
| `POST R` `{code, name, description?, selector}`                                              | `posting_rule.create`           | 201, `Location`                    |
| `POST R/{id}/versions` `{effective_from, description?, legs}`                                | `posting_rule.update`           | 201, `Location`                    |
| `GET V/{id}`                                                                                 | `posting_rule.view`             | the version with its legs          |
| `PATCH V/{id}` `{row_version, effective_from?, description?, legs?}`                         | `posting_rule.update`           | 200                                |
| `POST V/{id}/preview` `{facts, mode?, mapping_set_id?}`                                      | `posting_rule.view`             | 200, writes nothing                |
| `POST R/dry-run` `{event_code, product_class?, posting_date, facts, mode?, mapping_set_id?}` | `posting_rule.view`             | 200, writes nothing                |
| `POST V/{id}/submit` `{preview_facts, mapping_set_id?}`                                      | `posting_rule.submit`           | 200                                |
| `POST V/{id}/approve` `{reason?}`                                                            | `posting_rule.approve`          | 200                                |
| `POST V/{id}/reject` `{reason}`                                                              | `posting_rule.approve`          | 200, a draft again                 |
| `POST V/{id}/cancel` `{reason}`                                                              | either; not the author: approve | 200                                |
| `POST V/{id}/retire` `{reason, effective_to}`                                                | `posting_rule.approve`          | 200                                |

- Every check is tenant-wide, and each code is paired with `posting_rule.view`.
- The keyset page is `{items, next_cursor, page_size}`, with `size` 25 by default and at most 100. A last page that is
  exactly full still gives a cursor. Every list error is `400 invalid_parameter`. `event_code` matches whole.
- A rule is `{id, code, name, description?, selector: {event_code, product_class?, currency_code?}, row_version}`. It
  can't be changed, archived or deleted. A missing product class or currency means any.
- `code` matches `^[A-Za-z0-9._-]{1,64}$`, `event_code` `^[A-Z][A-Z0-9_]{0,63}$`, `product_class`
  `^[A-Z][A-Z0-9_:.-]{0,63}$`. The same code or the same selector is `409 posting_rule_duplicate`.

### 10.2 A version and its dates

`{id, rule_id, version_number, status, effective_from, effective_to?, description?, status_reason?, row_version}`, with
`legs` on the single read and on every mutation's answer. It names nobody and has no timestamps (AG-55).

| Status             | Meaning                                                   | Answers for its dates |
| ------------------ | --------------------------------------------------------- | --------------------- |
| `DRAFT`            | being written; carries the reason when it was returned    | no                    |
| `PENDING_APPROVAL` | submitted                                                 | no                    |
| `ACTIVE`           | approved, whether or not it has started                   | yes                   |
| `SUPERSEDED`       | a later version was approved; it ends the day before that | yes                   |
| `RETIRED`          | stopped on a chosen last day                              | yes                   |
| `CANCELLED`        | a closed draft                                            | no                    |

Both dates are inclusive. A rule has one version in preparation at most. Approving sets the open version's
`effective_to` to the day before the new start.

### 10.3 A leg

An ordinary leg has a `side`, an `amount_source` (the fact it draws on), exactly one of `account_id` and `account_role`,
an `amount_percentage` (more than 0, at most 100, six decimals, `100` by default), `is_residual` (takes what is left of
its fact on its side), `settles_at_carrying` and a `narrative` (at most 200). The rounding leg takes an account and a
narrative only. **The request calls its flag `rounding`; the answer calls it `is_rounding`.** A version has 1 to 50 legs,
one rounding leg, and one residual per fact and side.

- On create and amend each fixed account must be active and postable (`account_not_postable`) and not reserved for the
  engine (`fx_revaluation_account_restricted`, `fx_realised_account_restricted`, `inter_branch_account_restricted`).
- From preview and submission on, the legs need a debit and a credit (`posting_rule_legs_one_sided`), a residual where a
  fact is split on a side with something left for it (`posting_rule_split_without_residual`), and sides that can be equal
  (`posting_rule_legs_never_balance`). **An unbalanced draft can be saved.**
- At submission and approval all legs of one fact sit on accounts of one currency
  (`posting_rule_fact_currency_conflict`), a rounding leg is on the FX rounding account and a settling leg on a foreign
  monetary account, alone there for its fact (`posting_rule_legs_invalid`), and a settling leg needs a realised FX account
  (`fx_realised_account_missing`).
- A share is rounded half to even to the currency's minor unit.

### 10.4 A sample amount (fact)

`{code, amount, currency_code, position_reference?, functional_per_unit_rate?, branch_id?}`. The facts must be exactly
the ones the legs name. A foreign currency needs a rate, and a leg on a control account a position reference. The page
sends no `branch_id`. A submission's facts are checked as a posting would be, and **not stored**: the approver never sees
them. With role legs and no mapping set, only the arithmetic is checked.

### 10.5 Checks, first failure wins

| Act            | Order                                                                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| create version | permission, 404, one in progress (`posting_rule_version_in_progress`), legs and accounts                                                                                                        |
| amend          | permission, 404, author (`posting_rule_not_the_maker`), draft (`posting_rule_version_not_editable`), version (`posting_rule_version_stale`), legs and accounts                                  |
| submit         | permission, 404, state (`posting_rule_transition_not_allowed`), author, shape, accounts and currencies, facts present (`posting_rule_preview_required`), mapping set, facts fit, balance        |
| approve        | permission, 404, state, second person (`posting_rule_self_approval`), shape, accounts, currencies, mapping sets (`mapping_set_shape_conflict`), rivals (`posting_rule_selector_overlap`), dates |
| reject         | permission, reason, 404, state; no second-person check                                                                                                                                          |
| cancel         | either permission, reason, 404, state, approve code when not the author (`forbidden`)                                                                                                           |
| retire         | permission, reason, last day (`posting_rule_effective_to_required`), 404, state, not the approver (`posting_rule_self_approval`), dates                                                         |

All codes have the `accounting.` prefix except `forbidden`. The dates of an approval are `posting_rule_window_invalid`:
409 when the version starts on or before the current one's start or over a closed window, 422 when it would close the
current version on or before the business date, or take days another rule has already answered for. The mapping-set check
covers only approved sets that map **every** role; a version whose roles no set maps is approved without a word. Only
`PATCH` takes a `row_version`.

### 10.6 Preview and dry run

A preview tries one version, in any status. A dry run gives an event and a date, and the platform picks the rule and the
version as a posting would. Both take 1 to 50 facts (8.4) and answer 200 with:

- `legs`: `{account_id, side, amount, currency_code, narrative, subledger_reference, functional_per_unit_rate,
functional_amount, branch_id}`. The last amount is set only where a rate was given.
- `problem`: `{code, detail}` or null, the **first** defect only. With `mode: STRICT` the defect is an error instead. A
  preview defaults to `REPORT_PROBLEM` and a dry run to `STRICT`, so the pages always send `REPORT_PROBLEM`.
- a preview adds `version`, `rule`, `functional_currency` and `selector_matches_facts_currency` (false when the rule is
  for another currency than the facts); a dry run adds `posting_rule_version_id` and no name.

| Act     | Order                                                                                                                                               |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| preview | permission, 404, shape (422), roles without a set (200, no legs, problem `mapping_set_required`), the set (404, 409, 422), facts fit (422), problem |
| dry run | permission, the set exists (404), the rule (`posting_rule_not_found` 422, `posting_rule_ambiguous` 409), then as a preview from the shape on        |

- A rule answers when its event is the same, its product class and currency are the given ones or unset, and an approved,
  replaced or retired version covers the date. The rule with the most of the two set wins, and two as specific are
  ambiguous. The currency is the facts' own when they share one, and the functional currency when they are mixed.
- Neither checks the period, the business date or a branch, so a posting can still be refused for those.
- A settling leg shows at the given rate. The posting uses the carried value and adds the realised gain or loss.
- Both routes are idempotent: a repeated key replays the first answer, so each run sends a new one.

## 11. Account classification

Captured at `643be2c`, which added these routes and one refusal to the chart. A regulatory pack holds the reporting
lines, by scheme (`CASH_FLOW`, `EQUITY_COMPONENT`, `RETURN_LINE`) and `statement_code`: the scheme's own name, or a
return's form such as `MSP2_05`. An account takes at most one line on each.

Everything here is checked tenant-wide, with the chart's own codes.

| Method and path (`/api/v1/accounting`)  | Permission          | Success                                                              |
| --------------------------------------- | ------------------- | -------------------------------------------------------------------- |
| `GET /classifications/reporting-lines`  | `gl_account.view`   | 200 page of the pack's lines in force; `scheme`, `statement_code`    |
| `GET /classifications/requirements`     | `gl_account.view`   | 200 `{pack_bound, required_schemes}`                                 |
| `GET /classifications/incomplete`       | `gl_account.view`   | 200 page of postable active and inactive accounts by code; `scheme`  |
| `GET /gl-accounts/{id}/classifications` | `gl_account.view`   | 200 page of the account's lines                                      |
| `PUT /gl-accounts/{id}/classifications` | `gl_account.update` | 200, a plain list. Body `{classifications}`, at most 50, all of them |

### 11.1 Responses

- **Line:** `id`, `scheme`, `statement_code`, `section` (`CASH`, `OPERATING`, `INVESTING` or `FINANCING` on a cash flow
  line, else null), `line_code`, `labels` (by language).
- **An account's line:** the same with `reporting_line_id` for `id`, no `section`, and `in_force`. A replaced line is read
  as its successor of the same code; one with no successor has `in_force: false`.
- **Incomplete account:** `account_id`, `code`, `name`, `account_class`, `status`, `missing` (schemes). Without `scheme`
  it lists accounts lacking a required scheme; with one, accounts lacking that scheme, required or not.

### 11.2 Which accounts, and refusals

`CASH_FLOW` takes assets, liabilities and equity, `EQUITY_COMPONENT` equity, and `RETURN_LINE` every class. The author
classifies a draft; an active or inactive account changes at once, with no second person.

A save may send `expected_reporting_line_ids`, the lines the account was read with: 409
`gl_account_classifications_changed` when they are no longer those.

A save is refused with 404 `gl_account_not_found`; 409 `gl_account_not_amendable` (submitted or cancelled) or
`classification_pack_missing`; 403 `gl_account_not_the_maker`; 422 `classification_invalid` (a form twice, or too many),
`classification_line_invalid`, `classification_not_applicable` (a header account, or a class the scheme doesn't take) or
`gl_account_unclassified` (a required scheme is missing on an active or inactive account).

Submitting or approving an account now also answers 422 `gl_account_unclassified`, without naming the scheme.

# Accounting gap review: platform against frontend

What the platform serves that the frontend does not use, and where the frontend has fallen behind. The
work that follows from it is in
[`2026-12-23-accounting-completion-00-index.md`](../plans/2026-12-23-accounting-completion-00-index.md).

## Pinned commits

| Repository | Commit    | Pull request                                          |
| ---------- | --------- | ----------------------------------------------------- |
| Platform   | `643be2c` | #713, classify accounts to the pack's reporting lines |
| Frontend   | `99ec388` | #176, dependency group                                |

The review was made at platform `16e5e4f`. The owner then moved the pin one commit, to `643be2c`, which
only adds account classification.

Everything below is true at these commits only. Later platform changes are handled once, in the final
catch-up. The accounting contract
([`2026-12-16-accounting-api-contract.md`](2026-12-16-accounting-api-contract.md)) was captured at
platform `2e6453a`, so it predates all the drift listed here.

**Method.** Controllers, request and response types, migrations and problem codes were read from source
and compared with the frontend's API calls, schemas, permission map and labels. Nothing was run against
a live platform.

## Coverage

| Area            | Routes | Used | Unused |
| --------------- | -----: | ---: | -----: |
| Accounting      |    118 |   46 |     72 |
| Everything else |    142 |  134 |      8 |
| **Total**       |    260 |  180 |     80 |

The eight unused routes outside accounting need no work: destroying a data key and re-wrapping the
key-encryption key were declined (regulatory decision 9), and six are single-record reads whose data
the pages already have.

## Unused accounting routes

All paths are under `/api/v1/accounting`.

| Feature                  | Routes | What a user can't do today                                          | Slice |
| ------------------------ | -----: | ------------------------------------------------------------------- | ----- |
| Year-end close preview   |      1 | See what closing the final period will post                         | 2     |
| Opening balances         |     13 | Bring opening balances in, have them approved, or reverse them      | 3     |
| Exchange rates           |      6 | Propose or approve the daily and closing rates                      | 4     |
| Exchange-rate tolerances |      7 | Set how far a journal's rate may be from the approved rate          | 4     |
| FX revaluation           |      4 | Revalue foreign balances at period end                              | 5     |
| Trial balance export     |      1 | Download the trial balance                                          | 6     |
| Account balance          |      1 | See an account's current balance on its record                      | 6     |
| Balance watch thresholds |      6 | Set the limit above which a suspense or clearing balance is counted | 6     |
| Account mapping sets     |     10 | Map account roles to accounts, for posting rules                    | 7     |
| Posting rules            |     14 | Define, test, approve or retire posting rules                       | 7     |
| Account classification   |      5 | Say which statement and return lines an account belongs to          | 8     |
| Reconciliation, rebuilds |      4 | Reconcile control accounts and see rebuild history                  | none  |
| **Total**                | **72** |                                                                     |       |

Slices 2 to 8 use 68 of the 72. The other four are left out: reconciliation needs a sub-ledger to
compare with, and no product module supplies one yet.

## Drift in screens already shipped

These come first (slice 1), because they affect pages people use now.

| #   | Area                 | What is wrong today                                                                                                                                                                                                                 | Effect                                                                                                                                                                                         |
| --- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Account designation  | `FX_REALISED`, `RETAINED_EARNINGS` and `INTER_BRANCH` are missing from the form                                                                                                                                                     | **No one can name a retained-earnings account in the app, so a fiscal year's final period can't be closed without using the API.** The designation can change only while an account is a draft |
| D2  | Manual journals      | The frontend doesn't know a line's `settles_at_carrying` flag                                                                                                                                                                       | **Editing a draft that carries the flag drops it silently**, and the journal posts differently                                                                                                 |
| D3  | Reversal             | Closing and opening journals show Reverse, but the platform always refuses it                                                                                                                                                       | A dead end with a generic error                                                                                                                                                                |
| D4  | Period close         | No message for: an open period left in the year, no retained-earnings account, more than 2,000 accounts to close in a branch, reopening inside a closed year, a year followed by a closed one                                       | Generic error at year end                                                                                                                                                                      |
| D5  | New fiscal year      | No message when the dates don't fit the regulatory pack's financial year                                                                                                                                                            | Generic error                                                                                                                                                                                  |
| D6  | Account deactivation | No message for the realised-FX, retained-earnings and inter-branch accounts, which can't be deactivated                                                                                                                             | Generic error                                                                                                                                                                                  |
| D7  | Permissions          | Six mutations have no paired view in `auth/permission-views.ts`: `account_mapping.propose`, `account_mapping.approve`, `journal.post_inter_branch`, `opening_balance.prepare`, `opening_balance.approve`, `opening_balance.reverse` | A screen gated on them would offer an action the platform refuses                                                                                                                              |
| D8  | Permission count     | The fake API has 113 codes; the platform has 121 (120 active)                                                                                                                                                                       | Tests don't match the platform                                                                                                                                                                 |
| D9  | Journal types        | `CLOSING` and `OPENING` have no label                                                                                                                                                                                               | Shown as `Unknown (CLOSING)`                                                                                                                                                                   |
| D10 | Readiness            | `retained_earnings_account_designated` has no label                                                                                                                                                                                 | Shown as a raw code on the business date page                                                                                                                                                  |
| D11 | Balance sheet        | The current-earnings line says there is no year-end close yet                                                                                                                                                                       | Wrong since the year-end close shipped                                                                                                                                                         |

Two more changes belong to later slices: the trial balance's `exclude_closing_journals` option (slice 2)
and an account's `balance_watch` tag (slice 6).

## Constraints that shape the plan

1. **Most institutions can't post opening balances yet.** Member shares, deposits and loans sit on control
   accounts. The platform refuses to submit a batch with a control-account line unless a product module
   supplies the matching member detail
   (`accounting.opening_subledger_detail_unavailable`), and none does. The platform records this as an open
   owner decision (ADR 0061, B5 and open item (a)). Until then the screens can prepare drafts, but can
   post only a batch without control accounts.
2. **Opening balances must come first.** A batch is refused once the institution has any other journal
   (`accounting.opening_after_first_journal`). Only one batch can be open or posted at a time, and only a
   break-glass reversal frees the slot.
3. **The opening date** must be before the business date and inside an open period. A batch whose branches
   don't each balance also needs an active account with the inter-branch designation, which the app can't
   set until D1 is fixed.
4. **CSV import** takes at most 2,000 lines and 512 KiB, with the exact header
   `account_code,branch_code,currency,direction,amount,exchange_rate,subledger_item_count`. A quotation
   mark anywhere is refused, and one bad row refuses the whole file, by row number.
5. **Year end works without foreign currency, but not the other way round.** Once an institution has
   foreign balances, a period can't close until closing rates are approved and the revaluation has been
   run. So exchange rates (slice 4) must come before revaluation (slice 5).
6. **Posting rules have no caller yet.** Product modules will trigger them. Until then the screens can
   define, test and approve rules, but no transaction uses them. Rules can name a role instead of an
   account, so mapping sets come first.
7. **No regulatory pack has reporting lines yet.** They come with a later platform migration (#525). Until
   then an account can't be classified, and nothing requires it.
8. **Balance watch shows no result.** The platform counts breaches in its monitoring only; no route
   returns which accounts are over the limit.

## Open platform work not counted

| Pull request | What it adds                                                                     |
| ------------ | -------------------------------------------------------------------------------- |
| #712         | Member design documents                                                          |
| #714         | Member module schema and numbers; no routes. The first step towards constraint 1 |

A planned platform change (issue #533) will also rename the staff `member_number` to `staff_number`, which the
user pages show. It belongs in the final catch-up.

## Decisions

| #   | Decision                                                                                | By      | Cost if wrong                                       |
| --- | --------------------------------------------------------------------------------------- | ------- | --------------------------------------------------- |
| 1   | Write this review and the plan index before any implementation                          | Owner   |                                                     |
| 2   | Scope is slices 1 to 7; the later pin adds slice 8                                      | Owner   |                                                     |
| 3   | Prepare for foreign currency: slices 4 and 5 are in                                     | Owner   |                                                     |
| 4   | Opening balances get CSV import and an editable table                                   | Owner   |                                                     |
| 5   | Pin the platform (now `643be2c`), with one catch-up at the end                          | Owner   | The catch-up grows with every platform merge        |
| 6   | Reconciliation and rebuild history are out until a product module supplies a sub-ledger | Session | Add a slice; the routes are already in the contract |
| 7   | Slice 1 keeps and shows `settles_at_carrying`; the control to set it comes in slice 5   | Session | Until then the flag can be set only through the API |
| 8   | Balance watch goes in slice 6, with the other small additions                           | Session | Move it to its own pull request                     |

## Assumptions

1. The platform's `main` is what will be deployed; open pull requests don't count.
2. The first institutions keep their books in one currency, with some foreign accounts.
3. The platform isn't changed by this work. Missing fields and filters are recorded in
   [`docs/backend-accounting-gaps.md`](../../backend-accounting-gaps.md), from AG-28.
4. No data-repair is needed for D1 or D2: no live institution has closed a year or used the settlement
   flag.

# Backend accounting gaps

Gaps between what the Accounting workspace needs and what the platform's accounting REST API
provides, found while scoping the module on 2026-12-16. The frontend does **not** change the
backend: each gap is handled in the UI by omission, derivation or a guided state, and is listed here
so it can be tackled in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` @ `2e6453a`, by reading the accounting
  controllers (`src/main/kotlin/com/finaxis/platform/accounting/adapter/inbound/web`), their DTOs,
  `ApiPaths.kt`, `docs/architecture/accounting-*.md` and the readiness report. No live probes. DTO
  and error-code details are verified slice by slice; entries marked **To verify** have not been.
- **Priority, Status, Frontend handling:** as in [`backend-gaps.md`](backend-gaps.md). Entries are
  numbered `AG-n` and use **Open** until the platform closes them.
- Re-verify against the platform before each slice and record the commit here.
- Companion: [`superpowers/specs/2026-12-16-accounting-module-design.md`](superpowers/specs/2026-12-16-accounting-module-design.md).

## AG-1. Keyset pagination without totals (P1, Open)

**Gap.** `GlAccountController.list`, `ManualJournalController.list`, `JournalController` search,
`PostingRuleController` lists, `ControlAccountReconciliationController` runs and the ledger report
return `ApiKeysetPage` (`items`, `next_cursor`, `page_size`): no total, no page number, no previous
link. Fiscal years and periods, exchange rates and tolerances, FX runs, rebuilds and revisions
return `ApiPage` with `page` and totals.

**Frontend handling.** A cursor list kit (`useCursorNavigation`, `CursorPaginationBar`): Next, and
Previous through a bounded `trail` of earlier cursors in the URL. No total is shown or invented.
**Ask of the platform (optional).** Offer `total_items` or an offset page on the chart and manual
journal lists so they match the rest of the API.

## AG-2. The chart list has one filter (P1, Answered)

**Gap.** `GET /accounting/gl-accounts` accepted `cursor`, `size` and `control` only.

**Frontend handling.** The chart is searched (AG-8) and filtered by status, class, control and balance watch.

**Resolution.** `status`, `account_class`, `account_usage`, `currency_code` and `balance_watch`, in the platform's list filters pull request.
There is no filter by parent: the roll-up shows an account's sub-accounts.

## AG-3. No cross-resource accounting approval queue or count (P1, Closed)

**Closed.** `GET /accounting/approvals` lists all 11 kinds that wait for the caller, the oldest first, by `type`, and
`/pending-count` counts the same records. The Approvals page is that one list, and Home shows its total. What follows,
and the two "AG-3 (extended)" notes below, is how it was.

**Gap.** `GET /tenant/approvals/pending-count` states that accounting approvals are not included.
Accounts have no status filter (AG-2); period close requests are listed only per period
(`/fiscal-periods/{id}/close-requests`); posting-rule versions only per rule; exchange rates and
tolerances have status filters; manual journals have a `status` filter.

**Frontend handling.** The Accounting approvals area lists only what one filtered read can answer
(manual journals by status, rates and tolerances by status). Accounts and period close requests
are reached from their own lists and records. Counts come from the page that was read, never from
a scan. **Ask.** A pending-approval count and a cross-resource list, or the missing filters.

## AG-4. Journal search needs a date window and has few filters (P2, Partly answered)

**Gap.** `GET /accounting/journals` requires `from` and `to` and filtered only by `branch_id` and `fiscal_period_id`; entry numbers are found
only by `/by-number/{entry_number}`.

**Frontend handling.** A required date window (defaulted to the year to date), a branch and a type filter, and a "go to entry number" box. An
account's journals are its ledger.

**Resolution.** `entry_type`, in the platform's list filters pull request. **Still open:** amount and source filters.

## AG-5. No reference-data endpoints (P2, Open)

**Gap.** Account classes, usages, designations, control sub-ledger kinds, posting-rule event
codes, status vocabularies and the supported currency set are not served by any route (**To
verify** for event codes).

**Frontend handling.** `modules/accounting/reference-data.ts`, hard-coded and documented, each table
citing the backend enum, pinned by a unit test, and tolerant of unknown values on read. A new
backend value shows as "Unknown (CODE)" and cannot be chosen in a form until the table is updated.

## AG-6. Date format: `dd-MM-yyyy` everywhere, not ISO (P2, Re-scoped)

**Verified 2026-12-16** (platform `2e6453a`; detail in
[`superpowers/specs/2026-12-16-accounting-api-contract.md`](superpowers/specs/2026-12-16-accounting-api-contract.md) section A.3).

**What the source says.**

- **Query dates** are strict `dd-MM-yyyy`: `parseQueryDate` (`AccountingCaller.kt`) refuses anything
  else with `400 invalid_parameter`, and the accounting controllers' OpenAPI declares the pattern
  `^\d{2}-\d{2}-\d{4}$`.
- **Body dates and response dates** are `dd-MM-yyyy` as well. `ApiJsonCodec` (`common/web/api`) is the one
  JSON codec for every public MVC payload and serialises every `LocalDate` with `ApiDateFormats.DATE`
  (`dd-MM-uuuu`, strict). So the accounting responses (`start_date`, `posting_date`, `business_date`,
  `as_of_date`, `rate_date`, and so on) are **not ISO**.
- **Datetimes** (`posted_at`, `requested_at`, `decided_at`, `amended_at`) are ISO 8601 with an explicit
  offset (`ISO_OFFSET_DATE_TIME`).
- **The platform's own prose contract agrees**: `docs/api/foundation-api.md` states the business-date format
  as `dd-MM-yyyy` (line 89) and says that a `from` or `to` that is not `dd-MM-yyyy`, including an ISO
  date, is a 400 (line 3018 and line 3097).
- **The one ISO date on the wire** is inside the journal search cursor, `<yyyy-MM-dd>.<uuid>` (AG-7).

**Consequence.** The premise of the original entry (that other platform routes use ISO dates) is not
supported by the evidence read, and no platform change is requested. The Accounting workspace keeps one
conversion pair at the contract boundary, as the design says; it converts `dd-MM-yyyy` in both directions
for `LocalDate` fields and keeps ISO for datetimes. URLs the user sees carry ISO dates (a frontend choice).
**Still to verify:** whether any non-accounting route takes an `Instant` query value (the audit window
`occurred_from` is typed `Instant`; its wire form is NOT VERIFIED).

**Status:** Re-scoped. No platform change requested unless a route is found that breaks the convention.

## AG-7. Keyset cursors: kinds, binding and expiry (P2, Open)

**Verified 2026-12-16** (platform `2e6453a`; the per-route table is contract section A.8).

**What the source says.** Every keyset route returns a cursor, and no two are alike:

| Route                                            | Cursor                                                              | Bound to caller                                                     | Expires                                                 | Malformed or foreign: status and code                                                                                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /gl-accounts`                               | plain: the last account code                                        | no                                                                  | no                                                      | `400 invalid_parameter`                                                                                                                                                   |
| `GET /journals` (search)                         | plain: `<yyyy-MM-dd>.<uuid>` (posting date, id)                     | **no**                                                              | no                                                      | `400 invalid_parameter`                                                                                                                                                   |
| `GET /manual-journals`                           | plain: the last manual-journal uuid                                 | no                                                                  | no                                                      | `400 invalid_parameter`                                                                                                                                                   |
| `GET /control-accounts/{id}/reconciliation-runs` | plain: the last run uuid                                            | no                                                                  | no                                                      | `400 invalid_parameter`                                                                                                                                                   |
| `GET /posting-rules`, `…/{id}/versions`          | plain: the last rule code; the lowest version number                | no                                                                  | no                                                      | `400 invalid_parameter`                                                                                                                                                   |
| `GET /reports/gl-accounts/{id}/ledger`           | **sealed**: `v1.<payload>.<mac>`, HMAC-SHA256 (`LedgerPageCursors`) | **yes**: organisation, actor, account, branch and window are sealed | **30 minutes** (`finaxis.accounting.ledger-cursor.ttl`) | `422 accounting.report_cursor_invalid` (forged, expired, another caller's or window's); `422 accounting.report_cursor_stale` (the ledger changed since the page was read) |

- The journal search cursor is a plain pair and **is not caller-bound** (confirmed): a cursor copied from
  one caller's walk resumes another caller's walk, and it does not expire. Its only check is shape
  (`parseJournalCursor`).
- The ledger cursor is sealed and caller-bound (confirmed), and it expires after 30 minutes (default; the
  configuration key is `finaxis.accounting.ledger-cursor.ttl`). Its refusals are one message, with no echo of the token.
- The sub-ledger statement cursor (`SubledgerStatements.kt`, codes `accounting.statement_cursor_invalid` and
  `accounting.statement_cursor_stale`, both `422`) is **not served by any REST route** in the accounting
  web adapter at this commit (NOT VERIFIED elsewhere in the repository). The earlier entry's reference to a
  "sub-ledger page token" therefore describes code with no route yet.
- **Page size.** The keyset routes take `size` (default 25, maximum 100); the GL chart answers an out-of-range
  size `422 accounting.gl_account_invalid_page_size` although its OpenAPI says `400`; the ledger answers
  `422 accounting.report_page_size_invalid` although its OpenAPI says `400`. The runtime status is the service's.
  The contract records both.

**Frontend handling (unchanged, now grounded).** The cursor kit treats a cursor the backend refuses (any
`400 invalid_parameter` on a paging route, or `422 accounting.report_cursor_invalid` or `…_stale` on the
ledger) as "start from the first page" with a note, never an error page. A bookmark of a deep page degrades
the same way. A cursor that the backend accepts but that belongs to another walk (the journal search, which
is not bound) is not detectable by the frontend; that is a platform property, recorded here.

**Ask of the platform (optional).** Bind the journal search cursor to the caller and the window, as the
ledger's is, and make the keyset cursors share one envelope and one error status.

## Slice 2 notes (chart of accounts)

- **AG-8: no search or lookup of accounts by code. Closed:** `q` on `GET /gl-accounts` keeps the accounts whose code
  starts with it or whose name contains it, and the chart searches by it. The pickers still read the chart once and
  filter in the browser, because that shows every account at once. How it was: the chart list filtered only by `control` (AG-2), so the
  create form takes the parent account as a pasted ID rather than a picker (a picker would be an unbounded
  option set). Ask: a `code` or `q` filter on `GET /gl-accounts`.
- **AG-9: the record carries no author or approver. Closed:** the account has `created_by`, `submitted_by` and
  `approved_by`, each a person or null; the record shows them and leaves out what the caller may not do. How it
  was: the UI cannot know that the current member authored a
  draft or approved an account, so it shows Edit, Approve and Deactivate and names the refusal
  (`gl_account_not_the_maker`, `gl_account_self_approval`) from the response. Ask: expose `created_by` and
  `approved_by` on the account.

## Slice 3 notes (fiscal calendar and period close)

- **AG-10: a fiscal period carries no closer, reopener or locker. Answered:** `closed_by` on the period's own read, in the platform's record facts pull request. Reopen and Lock are left out for whoever closed it, with a note that says so. How it was: The rule that the person who closed a
  period cannot reopen it (and the same for lock) is known to the UI only from the refusal, so Reopen and
  Lock are shown enabled and the named refusal appears in the dialog. Ask: `closed_by` on
  `FiscalPeriodResponse`.
- **AG-11: close requests name people by user id only. Answered:** `people` on the request, which `apiGet` keeps and
  `resolveUserNames` reads. How it was: No user read is open to every `fiscal_period.view`
  holder, so the UI shows "You" or "Another member" with a short id. Ask: `requested_by_name` and
  `decided_by_name`, or actor references.
- **AG-12: the `201` of a close request sets `Location` to `/fiscal-period-close-requests/{id}`, which has no
  `GET` route. Answered:** the route exists, under `fiscal_period.view`. No page needs it: a request is shown on its
  period. How it was: No route, although the service has a `get`. Ask: expose it, so a request can be opened by id.
- **AG-13: a missing fiscal year answers `accounting.fiscal_period_not_found`, and `GET /fiscal-years` has no
  `code` or status filter.** The years list therefore has no filters; the year's periods list does filter by
  status. Ask: a year-specific not-found code and a `code` filter.
- **AG-3 (extended): a pending close request is reachable only per period.** The Accounting approvals area
  (slice 4) cannot list close requests tenant-wide without walking periods, so it links to the period record
  instead.

## Slice 4 notes (manual journals and the approvals area)

- **AG-14: a manual journal carries no maker or submitter. Closed:** the list and the record have `created_by`,
  `submitted_by` and `approved_by`, and the record leaves out Edit, Submit, Cancel and Approve for whom the
  platform refuses them. How it was: `ManualJournalSummaryResponse` has no `created_by`
  or `submitted_by`, so the maker-only rules (`manual_journal_not_the_maker`) and self-approval
  (`manual_journal_self_approval`) are known only from the refusal, which the UI names. Ask: expose both.
- **AG-15: journal lines carry `account_id` only. Closed:** each line of a manual journal, a revision and a posted
  journal has `account_code` and `account_name`, for every reader of the journal, and the records show them without
  reading the chart. How it was: the record names accounts from the chart index (up to 500
  accounts, then single reads for up to 20 more); a reader without `gl_account.view` sees short ids. Ask:
  `account_code` and `account_name` on the line.
- **AG-16: no accounting read of the functional currency. Answered:** `functional_currency_code` on a manual journal, in the platform's record facts pull request. The New form, the thresholds and the by-laws still read the setting. How it was: The UI reads `base_currency` with `settings.view`,
  else derives it from a profit-and-loss account, else treats it as unknown and leaves balance to the server.
  Ask: `functional_currency_code` on the journal, or an accounting settings read.
- **AG-17: the manual-journal list has no total, branch filter or text search. Answered:** `branch_id` and `q` (a part of the title, or the start of the external reference), in the platform's list filters pull request. The list is still without a total; the approvals count is AG-3's. How it was: The approvals area therefore
  shows no count. Ask: `total_items` or a pending count, and `branch_id` and `q` filters.
- **AG-3 (extended): exchange rates and tolerances** are listable by status (G.2) but join the approvals area
  with their own later-release slice.
- **AG-8 (extended): the manual-journal account picker reads at most 500 accounts** and says so when the chart
  has more.
- **AG-4 (note):** concerns the posted-journal search only; the manual list's date window is optional.

## Slice 5 notes (posted journals, lineage and reversal)

Re-verified at `2e6453a` (the platform checkout, read only) on 2026-12-17.

- **AG-18: a posted journal carries no poster or preparer. Closed:** it has `posted_by`, and for a manual entry
  `prepared_by` and `submitted_by`; Reverse is left out for who posted or prepared it. How it was: `JournalResponse` has no `posted_by` and no
  `prepared_by`, so self-reversal is known only from its refusal (`accounting.journal_self_reversal`, 403),
  which the UI names. Ask: `posted_by`, and `prepared_by` for a manual entry, on `JournalResponse`.
- **AG-19: a branch-scoped reader searches one branch per request and never sees institution-level
  journals.** A search without `branch_id` needs `journal.view` tenant-wide (`JournalQueries`), so a
  branch-scoped reader's list holds only the journals of the branch it names, and the page says so. Ask: a
  search without `branch_id` that returns the caller's visible branches, as the get does, or a repeatable
  `branch_id`.
- **AG-20: a posting request has no read.** The lineage names a corrected posting request by id only, and
  `src/main` has no route for a posting request. Ask: `GET /posting-requests/{id}`, or the replacement's
  journal id on the lineage.
- **AG-21: a reversal's `403 forbidden` is shared.** The route gate (`hasAuthority('journal.reverse')`, the
  access-denied handler) and the prior-period break-glass (`journal.post_prior_period`, a
  `MissingPermissionException`) both answer `403` with code `forbidden`; the UI names the cause from the
  posting date it sent. Ask: a named code for the break-glass, such as
  `accounting.prior_period_permission_required`.
- **AG-4 (extended):** the posted search has no fiscal-period filter in the UI (the date window covers it),
  and no entry-type, account or text filter.
- **AG-15 (extended):** posted lines also carry `account_id` only; the record names accounts from the chart
  index, as the manual record does.

## Slice 6 notes (reports, read side)

Re-verified at `2e6453a` (the platform checkout, read only) on 2026-12-17.

- **AG-22: the ledger page carries no account code, name or class. Answered:** the ledger page has `account_code`, `account_name` and `account_class`, in the platform's report facts pull request. How it was: `AccountLedgerPageResponse` names the
  account by id only, so a reader without `gl_account.view` cannot title the ledger. The UI names it through
  one roll-up read rooted at the account over the ledger's window and branch (R8). Ask: `account_code`,
  `account_name` and `account_class` on `AccountLedgerPageResponse`.
- **AG-23: the roll-up and the income statement carry no `functional_currency_code`. Answered:** both have `functional_currency_code`, in the platform's report facts pull request. How it was: The trial balance and
  the balance sheet carry one, so the UI reads the currency with `settings.view` (AG-16) for these two. Ask:
  add `functional_currency_code` to the roll-up and income statement responses, as the other two have.
- **AG-24 (resolved by the platform at `d157449` and adopted): no report offers a comparative period.** The statements take one window (or one `as_of`), so a
  reader cannot set this year beside last year on one page. Ask: an optional comparative window on the
  income statement and the balance sheet.
- **AG-25: the statements omit header accounts.** The balance sheet and the income statement list postable
  lines only, so a line's `depth` and `parent_account_id` point at rows that are not there, and a nested
  statement cannot be drawn without the chart. The pages draw flat statements (R15) and keep the hierarchy in
  the roll-up. Ask: optional header subtotal rows on the statements, or the roll-up's subtree totals on the
  statement.
- **AG-26: the ledger cursor has no backward form.** The sealed token is up to 4096 characters, caller-bound,
  expires after 30 minutes and seals one position, so Previous needs earlier tokens the client cannot hold in
  a URL. The ledger offers First page and Next only (R7). Ask: a `prev_cursor`, or a short server-held cursor
  id that the client can keep in the URL.
- **AG-27: the roll-up response carries no window. Answered:** the roll-up has its currency, branch, period and dates, in the platform's report facts pull request. How it was: `AccountRollupResponse` is `{items}` only. In period mode,
  a reader without `fiscal_period.view` cannot resolve the period's dates, so a roll-up row's ledger link falls
  back to the ledger's default window instead of the roll-up's. Ask: return `from_date` and `to_date` (and the
  period id) on the roll-up response, then link with them.
- **AG-19 (extended):** a branch-scoped report reader reads one branch per request and never sees an
  institution-level figure (the note "Institution-level postings aren't included" says so), as with journals.
  Trial balance, roll-up, statements and ledger all take one `branch_id`, and the All branches option is
  offered only to a tenant-wide reader.
- **AG-7 (note):** the ledger's cursor handling is now R7: one token in the URL, no `trail`, and an expired,
  forged or stale token shows page one with its own note.
- **Current earnings** are the profit not yet closed to retained earnings. Platform #370 added the year-end
  close, so they restart after each one; before the first close they run from the first posting.

## Accounting completion notes (platform `643be2c`)

- **AG-28: a manual journal has no preview. Answered:** `GET /accounting/manual-journals/{id}/preview`, for a draft and
  one waiting for approval. The record shows it as Checks, with the lines a settlement will post.
- **AG-29: a close doesn't name its closing journals. Answered:** the search filters by `entry_type`, in the platform's list filters pull request. A closed year links to its closing journals. How it was: Neither the close response nor the close evidence lists
  them, and the journal search has no entry-type filter. The year record links to every journal dated the year's
  last day instead. Ask: the closing journal ids on the close evidence, or an `entry_type` filter on the search.
- **AG-30: a close request isn't checked until it is approved. Answered:**
  `GET /accounting/fiscal-periods/{id}/close-readiness` lists what would refuse the close. The dialogs show it, and
  the request can still be sent.
- **AG-31: an opening batch doesn't return its journals after approval. Answered:** the batch's `journals`, in the platform's record facts pull request. They are its approval's; each one's own page shows its reversal. How it was: `journals` is set only in the answer
  to approve and reverse, although the operations guide says `GET /{id}` has them, and the journal search has no
  entry-type or posting-request filter. The record looks through the journals of the opening date and compares
  their posting request. Ask: `journals` on `GET /{id}`, or a `posting_request_id` filter on the search.
- **AG-32: opening lines carry ids only and are replaced as a whole. Partly answered:** each line has `account_code` and `account_name`, in the platform's record facts pull request. A save still replaces the whole set. How it was: Editing 2,000 lines takes 20 reads and
  one save of everything, a changed line can't be sent alone, and lines can't be cleared. Ask: account and
  branch codes and names on a line, and a way to change, add or remove one.
- **AG-33: row problems are text.** `opening_lines_invalid` and `opening_import_invalid` put at most 20 row numbers and codes in `detail`,
  one per row. The frontend parses them strictly. Ask: a structured list (`row`, `code`), all rows included.
- **AG-34: nothing can be checked before submit. Answered:** `GET /accounting/opening-balances/{id}/readiness`, shown as
  Checks on the batch. Whether a batch may be created at all is still told only by trying. How it was: Balance, the period, control accounts and the inter-branch
  account are only judged there, and nothing says whether an organisation can still open. Ask: a dry run, and a
  read that says whether a batch may be created.
- **AG-35: submit, approve and reject take no `row_version`. Answered:** an optional `row_version` on the three, in the platform's decide-what-was-read pull request. The page sends what it read. How it was: A checker could approve lines newer than the ones
  on screen. The frontend reads the batch again first, which narrows the window without closing it. Ask: an
  optional `row_version` on the three.
- **AG-36: a batch's history is thin.** No names, no created time, no totals per branch, no reversal reason and
  no history route. Ask: the actors' names, `created_at`, the reversal reason and the transition log.
- **AG-37: a maker can't withdraw a pending batch. Answered:** `POST /accounting/opening-balances/{id}/withdraw`. How it
  was: Only a checker's rejection frees it. Ask: a withdraw act for
  the maker.
- **AG-38: `accounting_draft.cancel` doesn't imply `opening_balance.view`. Answered:** cancelling an abandoned batch
  asks for the view too, in the platform's opening-cancel-view pull request. How it was: A custom role can hold the right to
  cancel an abandoned batch without being able to see it. Ask: pair the view.
- **AG-39: control accounts can't be opened. Answered:** shares and tills now answer for their own accounts
  (`SHARE_CAPITAL` and `TELLER_CASH`); a class no module answers for is still refused. How it was: No module answers for sub-ledger detail yet, so submit refuses
  every such line. Ask: the first sub-ledger module's opening detail.
- **AG-40: opening balances have no template or export route.** The frontend writes the template from the header
  in the contract, so a new column would break it silently, and a batch's lines can't be downloaded to correct in
  a spreadsheet. Ask: a template route, and a CSV export of a batch's lines in the import's format.
- **AG-41: a refused batch of rates doesn't say which one was wrong. Answered:** `rates[n]` in `violations`, in the platform's decide-what-was-read pull request. The form says it on that row. How it was: Beyond field validation, `POST
/exchange-rates` answers one code and no violations. Ask: a violation naming `rates[n]`.
- **AG-42: a rate names people by id only. Answered:** `people` on the rate and on the tolerance. How it was: `proposed_by` and `decided_by` need a user read to become names, so
  a reader without one sees "Another member". Ask: names beside the ids.
- **AG-43: rates can only be decided one by one. Answered:** `POST /exchange-rates/approve` and `/reject`, up to 100,
  all or none. The list has checkboxes.
- **AG-44: an approved rate can't be revoked, and a superseded one doesn't link to its successor. Answered:**
  `POST /exchange-rates/{id}/revoke`, by someone other than its approver, and `superseded_by_rate_id`.
- **AG-45: rates sort by when they were proposed, never by their date.** Ask: a sort by `rate_date`.
- **AG-46: nothing says which tolerances are in force, or whether journals are being checked.** The list filters by
  status only, so the pages read one page of 100 approved tolerances. Ask: a currency filter, and a read of the
  check's state.
- **AG-47: retiring a tolerance takes no reason. Answered:** a reason is required, and kept as `retirement_reason`.
- **AG-48: a journal refused by the check doesn't say which line, rate or band was involved.** Ask: the line number,
  the approved rate and its date in the refusal.
- **AG-49: the revaluation preview doesn't report every refusal.** It names missing rates, but not a missing
  `FX_REVALUATION` account, a closed period or one that hasn't ended. Ask: the first refusal on the preview.
- **AG-50: a run's lines don't name their accounts. Answered:** every line has `account_code` and `account_name`, in the platform's record facts pull request. How it was: `account_code` is always null there, though the preview sets
  it, so the record joins the chart and shows a short id without `gl_account.view`. Ask: set it on runs too.
- **AG-51: nothing lists the accounts over their balance-watch threshold.** Only the scheduled sweep measures it, as
  counts in metrics. The chart has no `balance_watch` filter either. Ask: a paged read of watched accounts with
  their balance and threshold.
- **AG-52: the trial balance export can't leave closing journals out,. Answered:** `exclude_closing_journals` on the export, in the platform's report facts pull request. The file has the figures on the page. How it was: though the report can. Ask:
  `exclude_closing_journals` on the export.
- **AG-53: nothing serves the account roles, or says what uses a mapping set.** The 24 roles, their classes,
  the designations they ask for and the control-account rule are copied into the frontend (`modules/accounting/mapping-sets/account-roles.ts`). No
  route tells which posting rules need a role the set lacks, or which rules or products use a set, so the
  approval dialog warns about every unmapped role and the retire dialog can only ask people to check first. Ask:
  a role catalogue with its classes, and a coverage and "used by" read on a set.
- **AG-54: mapping set transitions take no `row_version`. Answered:** an optional `row_version` on the five, in the platform's decide-what-was-read pull request. How it was: A set can be returned, changed and submitted again
  between an approver opening it and approving it. The frontend reads it again just before approving, which
  narrows the gap but doesn't close it. Ask: an optional `row_version` on submit, approve, return, cancel and
  retire.
- **AG-55: a posting rule version names nobody, and no route lists the pending ones. Partly answered:** an optional `row_version` on the five acts, in the platform's decide-what-was-read pull request. The catalogue and the archive act stay open. How it was: A version has no author,
  submitter, approver or timestamp, so the pages can't say who must act and show an action its author may not take. The
  rule list has no version status and there is no list across rules, so an approver has no queue. Event codes, product
  classes and amount codes are free text with no catalogue: a misspelt one is approved and never matches, and a rule can't
  be corrected or archived. Submit, approve, reject, cancel and retire take no `row_version` (as AG-54). Ask: the people
  and times on a version, a list of versions by status, a catalogue from the product modules, an archive act, and an
  optional `row_version`.
- **AG-56: saving an account's reporting lines takes no `row_version`. Answered:** `expected_reporting_line_ids` on the
  `PUT`, and 409 `accounting.gl_account_classifications_changed`.
- **AG-57 (resolved by the platform at `d157449`, V75): no regulatory pack has reporting lines yet** (platform #525). Until one does, the pages say there is nothing
  to choose. Ask: the first pack's lines.
- **AG-58: a refused submit or approve doesn't say which statement or return lacks a line.** Ask: the missing schemes on
  `gl_account_unclassified`.
- **AG-59: a tenant can't see which languages a chart template has.** The template list and preview name none, and a
  missing one is refused only when asked for. The pages take the pack's languages from the regulatory profile, which
  needs `regulatory_policy.view`; anyone else is offered English. No route reads one template either, so a request
  names a template that is no longer offered by a short id. Ask: the languages on the tenant's template list, and the
  template's name and version on an adoption.
- **AG-60: the balance sheet and the income statement don't say when the books opened. Answered:** `books_opened_on` on both and `covers_from` on the income statement, in the platform's report facts pull request. How it was: A year before go-live their
  `comparative` is all zeros, with nothing to tell that apart from a year without postings; the cash flow and changes in
  equity carry `books_opened_on` and `covers_from`. The pages say the books may not have been open. Ask: the same two
  fields on these two statements.
- **AG-61: a line of the cash flow or of changes in equity can't be traced to its accounts.** Each line is a sum over
  the accounts classified to it, and no route names them, so the pages can't link a figure to its ledgers. The refusals
  `statement_accounts_unclassified` and `classification_not_applicable` name the accounts only in their prose, which the
  frontend doesn't show; the first links to the unclassified list, the second has no list to link to. Ask: the account
  ids and amounts behind a line, and the account ids on both refusals.
- **AG-62: a surplus appropriation doesn't name its journal, and its minimum isn't known until it posts. Answered:** the record's `journal` and each line's account, in the platform's record facts pull request. Its `limits`, `POST .../cancel-stranded` and an optional `row_version` are in the platform's appropriation limits pull request and the platform's decide-what-was-read pull request. How it was: Only the
  approve and reverse answers carry `journal`; read again it is null, so the record looks for the posting request among
  the posting date's journals and may not find it. The minimum reserve transfer (`minimum_percent`) is null until the
  appropriation posts, and no tenant route gives the pack's value or the balance of retained earnings the check uses, so
  a maker learns of a shortfall only from the refusal. Submit and approve take no `row_version` (as AG-54), and nobody
  can cancel a draft whose maker has left, as `accounting_draft.cancel` can for a manual journal. Ask: the journal ids
  on the record, the minimum and the available balance on a draft, an optional `row_version`, and the stranded-draft
  cancellation.
- **AG-63: a journal doesn't say that it belongs to a posting across branches. Answered:** `posting_journals`, the first one first, in the platform's record facts pull request. The record lists them, the dialog says they are reversed together, and Reverse is offered only from the first journal's branch and with the permission. How it was: Such a posting writes one journal per
  branch and reverses as a whole, from its first journal's branch, with `journal.post_inter_branch` as well. The record
  and its lineage name neither the other journals nor the first one, so the page can't warn before the reversal. The
  refusal for the permission is the shared `403 forbidden` (as AG-21), which the frontend names from what the caller
  holds; reversing a later journal of the posting from its own branch answers `reversal_branch_mismatch`, whose message
  can't name the right branch. Ask: the posting's journals on the record or its lineage, and a named code for the
  permission.
- **AG-64: a journal doesn't say that only its own module reverses it. Answered:** `reversed_only_by`, in the platform's record facts pull request. How it was: The platform refuses
  `module_journal_not_reversible` for a module that declares itself (`JournalReversalOwner`; today `shares`), and no
  answer names those modules, so the frontend keeps the list (`posted-rules.ts`) and names the refusal for a newer one.
  Ask: whether a journal can be reversed here, on the record.
- **AG-65: the approvals list doesn't say which period or rule holds its record.** A period close request is decided on
  its period and a posting rule version is opened under its rule, but the list gives `record_id` alone. The frontend
  reads `parent_record_id` where the platform sends it, and else opens the fiscal calendar or the posting rules. Ask:
  the parent's id on the row.

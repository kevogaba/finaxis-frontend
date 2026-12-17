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

## AG-2. The chart list has one filter (P1, Open)

**Gap.** `GET /accounting/gl-accounts` accepts `cursor`, `size` and `control` only. No search by code
or name, and no filter by class, usage, status, parent or currency.

**Frontend handling.** A flat list with the `control` filter. There is no status filter, so a
"pending approval" view of accounts cannot be a query; see AG-3. With a large chart the list is
browsed by cursor, which is slow to navigate. **Ask.** `code`/`name` search and `status`, `class`,
`parent_account_id` filters.

## AG-3. No cross-resource accounting approval queue or count (P1, Open)

**Gap.** `GET /tenant/approvals/pending-count` states that accounting approvals are not included.
Accounts have no status filter (AG-2); period close requests are listed only per period
(`/fiscal-periods/{id}/close-requests`); posting-rule versions only per rule; exchange rates and
tolerances have status filters; manual journals have a `status` filter.

**Frontend handling.** The Accounting approvals area lists only what one filtered read can answer
(manual journals by status, rates and tolerances by status). Accounts and period close requests
are reached from their own lists and records. Counts come from the page that was read, never from
a scan. **Ask.** A pending-approval count and a cross-resource list, or the missing filters.

## AG-4. Journal search needs a date window and has no other filters (P2, Open)

**Gap.** `GET /accounting/journals` requires `from` and `to` and filters only by `branch_id` and
`fiscal_period_id`. No filter by account, status, source, amount or text; entry numbers are found
only by `/by-number/{entry_number}`.

**Frontend handling.** A required date window (defaulted to the current period), a branch filter,
and a "go to entry number" box. **Ask.** `gl_account_id`, `source` and amount filters.

## AG-5. No reference-data endpoints (P2, Open)

**Gap.** Account classes, usages, designations, control sub-ledger kinds, posting-rule event
codes, status vocabularies and the supported currency set are not served by any route (**To
verify** for event codes).

**Frontend handling.** `modules/accounting/reference-data.ts`, hard-coded and documented, each table
citing the backend enum, pinned by a unit test, and tolerant of unknown values on read. A new
backend value shows as "Unknown (CODE)" and cannot be chosen in a form until the table is updated.

## AG-6. Query dates are `dd-MM-yyyy` (P2, Open)

**Gap.** Date query parameters (`from`, `to`, `as_of`, rate filters) use `dd-MM-yyyy` while other
platform routes use ISO dates (**To verify** per route).

**Frontend handling.** One conversion pair at the contract boundary; URLs the user sees carry ISO
dates; a unit test pins the round trip.

## AG-7. Keyset cursors can be caller-bound and expire (P2, Open, To verify)

**Gap.** The ledger's sealed cursor and the sub-ledger page token are bound to the caller. A
cursor used by another actor or after a change is rejected.

**Frontend handling.** The kit treats a rejected cursor as "start from the first page" with a note
(never an error page), and bookmarks of a deep page degrade the same way.

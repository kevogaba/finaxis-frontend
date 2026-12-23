# Accounting module: design

Status: **draft for approval** (2026-12-16). Backend evidence: `kevogaba/finaxis-platform` `main` @
`2e6453a` (controllers under `accounting/adapter/inbound/web`, `docs/architecture/accounting-*.md`,
ADRs 0019-0027, 0046-0048, 0051). Gaps found while reading it are in
[`docs/backend-accounting-gaps.md`](../../backend-accounting-gaps.md).

## Intent

The platform now has a complete accounting REST API (about 75 routes under `/api/v1/accounting`:
chart of accounts, fiscal calendar and period close, manual journals, posted journals and reversal,
posting rules, reconciliation, FX, reports). The frontend has none of it: it knows only the
accounting permission codes (`auth/permission-views.ts`). The goal is a third workspace, Accounting,
that reaches parity with that API, built slice by slice, each slice shippable.

Tenants grant accounting permissions freely: one person may be accountant, approver and controller,
or any one or two of those. So **nothing is role-driven**. Every page, tab, button and nav item is
gated by permission codes (`withViews`, `canTenantWide`, `canActOnBranch`, `ownAccessBlocked` as the
repo already does), and a blocked action is left out ([UI patterns](../../ui-patterns.md), which replaced showing it
disabled with its reason).

## Scope

**Release 1 (this design, six slices):**

| Slice                | Content                                                                                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation        | `/accounting` workspace, navigation, app-switcher entry, permission gating, the **cursor list kit**, fake-API scaffold, `lib/accounting` money/date helpers                                          |
| 2. Chart of accounts | Flat filterable list (`control` filter; client-side code/name search within a page is _not_ offered, see AG-2), record page, create, edit, submit, approve/reject, deactivate, cancel stranded draft |
| 3. Fiscal calendar   | Fiscal years, periods, open/close/reopen/lock, close requests (request, approve, reject, withdraw), close evidence                                                                                   |
| 4. Manual journals   | List, record with revisions, create/edit draft as a wizard, submit, approve/reject, cancel, cancel stranded; **Accounting approvals** area                                                           |
| 5. Posted journals   | Date-window search, record, by-number lookup, lineage, reversal                                                                                                                                      |
| 6. Reports (read)    | Trial balance, account ledger, rollup, balance sheet, income statement. **Export and printing are deferred** (decided)                                                                               |

**Later releases (not designed here):** posting rules and versions, reconciliation runs and
daily-balance rebuilds, exchange rates and tolerances, FX revaluation, report export.

**Non-goals:** changing the backend; a hierarchical chart tree (flat list decided, the ancestry
read shows a breadcrumb on the record only); generated API client (wire schemas stay hand-written
per domain, as AGENTS.md requires); a new UI or state library.

**Anti-goals:** a role-based UI; an unbounded list; a request that guesses a backend field; a page
that works only against the fake API.

## Constraints (from AGENTS.md, restated where they bite)

- MUI + Tailwind layout only, theme tokens, Server Components by default, narrow client boundaries.
- Reads: `apiGet(path, schema)` with a snake_case zod schema in
  `modules/accounting/<area>/<area>-contract.ts` transforming to camelCase; pages settle through
  `load()`; render `ErrorState`.
- Writes: Server Actions on `runServerAction`; forward the idempotency key the form minted;
  derive per-item keys for fan-out; RHF + zod for multi-field forms, `WizardForm` for the journal.
- Every list is server-paginated with state in the URL (see Cursor kit); no unpaginated list.
- Money is a **decimal string**, never a JS number (ADR 0019). Dates on the wire are `dd-MM-yyyy`
  in query params (AG-6); one helper pair converts at the contract boundary.
- E2E against the e2e build and `e2e/fake-api/`, endpoints mirroring the backend contract
  exactly, run-scoped state, no retries, scoped assertions. Axe clean.
- `pnpm check` and `pnpm test:e2e` clean per slice; README and AGENTS.md updated when the
  architecture changes (a new workspace does).

## Approaches considered

- **A. Thin vertical slices in dependency order (chosen).** Each slice: contract, fake API, pages,
  e2e, own plan. Same shape as the admin parity stack; the paging problem is solved first.
- B. Resource-by-resource, every action each: late first usable screen. Rejected.
- C. Read-only everything first, then mutations: designs maker-checker UX twice. Rejected.

## Decisions taken with the owner

1. First release is foundation + ledger core (slices 1-6), reports read-side only.
2. A new `/accounting` workspace.
3. Users hold any mix of accountant / approver / controller capabilities; permission-driven only.
4. One Accounting approvals area (reusing the admin approvals pattern).
5. Contract changes expected over time: schemas are per domain, one file to change; the gaps doc
   is re-verified against the platform before each slice.
6. Cursor list kit (not a backend change); flat chart list; reference data hard-coded and
   documented (below).
7. Gaps are recorded in `docs/backend-accounting-gaps.md`.

## Design

### Workspace and routing

Routes live under `app/(authenticated)/accounting/**`, modules under `modules/accounting/**`
(`accounting-module.ts`, `accounting-navigation.ts`, then one folder per area, following
`modules/administration`). The workspace is entered from the app switcher.

**My call (to confirm):** `ApplicationContextModule` stays derived from the organisation
(`resolveApplicationContextModule`); Accounting is a _route-level workspace within the tenant
context_, not a third context module, because the backend context (organisation and branch) is the
same for Administration and Accounting. The switcher gets a third tile that links to `/accounting`
and is shown only when the holder has at least one accounting view permission. The accounting
layout redirects a platform context to `/platform-admin`, as `admin/layout.tsx` does.

Navigation items carry `requiresAny` (the area's view code) and `tenantWide` / `anyBranch`
according to what the platform checks (journal and report reads are branch-aware: no coarse view
gate, `anyBranch`; chart, fiscal, posting rule reads are tenant-wide).

### Cursor list kit (slice 1; AG-1)

Chart, manual journals, posted journals, posting rules, reconciliation runs and the ledger answer
`{items, next_cursor, page_size}` with no total. A kit parallel to the page-number one:

- URL state: `size` (from `PAGE_SIZES`), `cursor` (current opaque cursor), and `trail` (the cursors
  of the pages already passed, bounded to 20), so **Previous** works and a bookmark opens at that
  page. Cursors are opaque and may be bound to the caller (ledger): an invalid or expired cursor
  (400) falls back to the first page with a note, never a thrown error.
- `useCursorNavigation()` wraps `useListNavigation()` (never an ad-hoc `URLSearchParams`).
- `CursorPaginationBar` beside `TablePaginationBar`: Previous, Next, rows per page, "Showing N";
  no total and no "page x of y". Counts the page cannot know are not invented.
- Reuses `ListToolbar` and the pending indicator. The existing page-number lists are untouched.
- AGENTS.md gains a line naming `CursorPaginationBar` as the keyset equivalent.

**Dated note (2026-12-17, slice 6, R7).** The ledger is the one list whose URL holds its cursor with no
trail: `cursor` alone, at most 4096 characters, so its bar's Previous becomes **First page** and Next sets
the cursor without growing a trail (`withoutTrail`). Page two's URL survives a reload while its token lives
(30 minutes). An expired, forged, foreign or stale token shows page one with its own note, and a malformed
one is never sent. The trail stays for the lists that already carry one. Gap AG-26 (no backward cursor).

The page-numbered accounting lists (fiscal years and periods, rates, tolerances, rebuilds, FX
runs, revisions) use the existing `TablePaginationBar`.

### Reference data (hard-coded, documented; AG-5)

`modules/accounting/reference-data.ts` holds account classes, usages, normal balance, designations,
control sub-ledger kinds, statuses and their chip tones, and the currency list (from
`Intl.supportedValuesOf('currency')`, as the settings module already does). Each table cites the
backend enum it mirrors. A unit test pins the lists to the `docs/` wire values so a drift shows as
a failing test, and the wire schemas parse enums as open strings with an "unknown" display so a
new backend value never breaks a page.

### Pages, per slice (pattern: list, record with tabs, drawers/dialogs for actions)

- **Chart:** list (code, name, class, usage, status, control, currency) with the `control` filter;
  record (details, ancestry breadcrumb, balance by branch, lifecycle history); create/edit drawers;
  Submit / Approve / Reject (reason) / Deactivate (reason) / Cancel stranded draft as `ReasonDialog`
  or `ConfirmDialog`, each gated by its code plus its view pair.
- **Fiscal:** years list, year record with its periods, period record (status, close evidence,
  close-request history). Open/Close/Reopen/Lock actions; Close follows the per-tenant
  maker-checker switch: when close requests are required the action becomes Request close and the
  approver decides on the request.
- **Manual journals:** list (status, date window), record (header, balanced lines with debit/credit
  totals, revisions tab), `WizardForm` for create/edit (header, lines, review) with client-side
  balance check mirrored on the server's, then Submit / Approve / Reject / Cancel.
- **Accounting approvals:** tabs for what the API can list by status today: manual journals
  (submitted), chart accounts (**no status filter, AG-2/AG-3**: shown from the chart list's status
  where exposed, otherwise through the record), period close requests (per period, AG-3). The tab
  set and its counts are honest about what the API supports; a count is never a scan.
- **Posted journals:** date-window search (from/to required), by-number jump, record, lineage
  (reversed-by / reverses), Reverse (permission `journal.reverse`, ownership guards as the
  platform defines).
- **Reports:** forms with fiscal period or date range and branch; statements rendered as accessible
  tables with `aria` totals; branch-scoped views say so (`SCOPED_BRANCHES_NOTE` pattern).

### Branch awareness

Journal and report reads take an optional `branch_id`; the platform decides visibility from the
caller's grants (no coarse gate). The UI never shows an institution-wide total to a branch-scoped
viewer: it names the scope (existing `SCOPED_BRANCHES_NOTE` kin).

**Dated note (2026-12-17, slice 5).** Posted-journal reads are target-aware: a search without
`branch_id` needs `journal.view` tenant-wide, with it at that branch; a single journal, its lineage and
the by-number read follow the reader's branch visibility. The reversal is tenant-wide, not
target-aware: `journal.reverse` at the route and tenant-wide in the service, so a branch-scoped grant
never reverses. The session rule for a branch-posted journal is the original's branch: it is reversed
only from a session selected on that branch (`accounting.reversal_branch_mismatch`, 403). Gaps:
AG-18 to AG-21 in `docs/backend-accounting-gaps.md`.

**Dated note (2026-12-17, slice 6).** Report reads are target-aware: `accounting_report.view` is asked at
the `branch_id` named (tenant-wide, or a BRANCH grant at that ACTIVE branch) before the branch is looked
up, and without `branch_id` it is needed tenant-wide. The trial balance, roll-up, both statements and the
ledger each take one branch per request, so a branch-scoped reader sees its branch's figures under the
scoped note and never an institution figure (AG-19, extended). The account balance follows the reader's
selected branch, or All branches for a tenant-wide reader (R17). Gaps: AG-22 to AG-26 in
`docs/backend-accounting-gaps.md`.

### Errors

Accounting error codes (`accounting.*`, for example `posting_date_in_future`,
`fiscal_period_not_yet_open`, `posting_retries_exhausted`, `functional_currency_frozen`) are mapped
to **named** guard failures in each action, never the raw backend message. `posting_retries_exhausted`
(409) is a retryable "the ledger was busy" state that keeps the form's input and idempotency key.

### Fake API and tests

`e2e/fake-api/` gains accounting endpoints per slice, only those a slice uses, mirroring the
platform contract exactly including its quirks (keyset paging, `dd-MM-yyyy`, decimal strings,
conflicts). Each slice has unit tests (contract parsing, rules), component tests and an e2e spec
with an axe scan. Nothing from the fake API enters app code.

### Contract drift

The contract document for accounting is a new file,
`docs/superpowers/specs/2026-12-16-accounting-api-contract.md`, written slice by slice from the
platform's DTOs and `foundation-api.md`, recording the commit it mirrors. Before each slice the
platform's accounting controllers are diffed against that commit; changes are recorded in the gaps
doc or the contract, and only the affected `<area>-contract.ts` and fake-API handlers move.

## Left to the builder

Component names and file layout inside each module, exact column sets, copy, icon choices, the
maximum trail length, and the order of work inside a slice. Slice plans go in
`docs/superpowers/plans/` (one per slice, index first), as for the admin work.

## Settled by the builder check (2026-12-16)

An independent read of this document raised seven questions; the project answered five, and two are
my calls.

- **Where the contract comes from.** The platform repo is readable by the builder
  (`kevogaba/finaxis-platform`, DTOs under `accounting/adapter/inbound/web/dto`, routes in
  `ApiPaths.kt`, wire notes in `docs/api/foundation-api.md`). Each slice starts with a
  _contract-capture_ step that writes its section of the accounting contract document from those
  files and records the platform commit; no field is guessed. A running instance is not needed.
- **Maker-checker switch.** Period close follows the tenant setting
  `require_maker_checker_for_period_close` (platform `TenantSettingCatalog`, foundation-api around
  line 2863). The frontend already reads the tenant settings catalogue, so the Fiscal slice reads
  that key to label the action Close or Request close, and falls back to reacting to the platform's
  named refusal if the read fails. Self-approval and ownership guards are read from the platform
  services per action during contract capture; where the UI can know them the action is left out
  with a note ([UI patterns](../../ui-patterns.md)), otherwise named from the refusal.
- **Tenant-wide or branch gating.** Fiscal-period lifecycle and exchange-rate actions are checked
  tenant-wide (`requireTenantPermission`); journal and report reads are branch-aware. The remaining
  journal and chart mutations are classified from their services during contract capture and
  recorded in the permission-views map in slice 1, with `e2e/fake-api-roles.spec.ts` pinning it.
- **Idempotency.** The platform accepts `Idempotency-Key` on every mutation, a replay returns the
  stored response (foundation-api around lines 382 to 386); the existing action pattern applies
  unchanged, including for the retryable 409 `posting_retries_exhausted`.
- **Money.** Amounts are decimal strings and responses carry their currency codes (the statements
  and rates carry `functional_currency_code`). **My call:** no decimal library; a small BigInt-based
  helper in `lib/accounting` for comparison and balance totals, in minor units per currency, with a
  unit test. A new dependency would need your sign-off, so it is not assumed.
- **Cursor stability.** Cursors are opaque and some are caller-bound (AG-7). **My call:** keep the
  `trail` design with graceful fallback to the first page, and verify behaviour in slice 1 before
  the list pages build on it.
- **Approvals coverage (owner-visible, see below).** The area lists only what the API can query.

## Open points flagged as my calls

1. Accounting is a route-level workspace, not a context module (above).
2. The approvals area lists only what the API can list (AG-3) rather than waiting on the backend.
3. `trail` in the URL for Previous, capped at 20 pages (deeper pages return to the first page).
4. Reference data pinned by a unit test rather than fetched.

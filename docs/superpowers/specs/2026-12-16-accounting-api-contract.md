# Accounting API contract (wire)

> Changes since this capture, up to platform `16e5e4f`, are in
> [`2026-12-23-accounting-completion-contract.md`](2026-12-23-accounting-completion-contract.md), which
> wins where the two differ.

Status: **captured from source** (2026-12-16), for the Accounting workspace slices; **adversarially
re-verified against the same commit** (2026-12-16): routes, permission codes, DTO fields, enums, paging
and the problem code and status of every throw site were re-read, corrections applied in place, and
items resolved from source are marked "verified".

- **Platform commit:** `kevogaba/finaxis-platform` `2e6453a40896d4cd742950dc39e1f5cb1d23a2cd`
  (`git -C /home/user/kevogaba/finaxis-platform rev-parse HEAD`, read-only). Every fact below was
  read from the controllers, DTOs, `ApiPaths.kt`, the common web layer and the application services
  at that commit. No live probe was made.
- **Companion documents:** [`2026-12-16-accounting-module-design.md`](2026-12-16-accounting-module-design.md)
  (design), [`docs/backend-accounting-gaps.md`](../../backend-accounting-gaps.md) (gaps AG-1 to AG-7),
  and the platform's own prose contract `docs/api/foundation-api.md` (section "Accounting", line 2721),
  which was used only as a cross-check. Where it and the source differ, the source is recorded and the
  difference is noted.
- **Scope of this capture:** the six areas named in the design (chart of accounts, fiscal calendar and
  periods and close requests, manual journals, posted journals, reports) are captured in full (routes,
  request and response field tables, enums, problem codes). Posting rules, reconciliation, FX
  revaluation, exchange rates and tolerances, and the daily-balance and account-balance reads are
  captured at route, cursor and code level (sections G and H); their field tables are **not yet
  captured in full** and are marked as such.
- **Notation:** field names are the **wire** names (snake_case). Types: `uuid`, `string`, `int`, `long`,
  `bool`, `date` (`dd-MM-yyyy`), `datetime` (ISO 8601 with offset), `decimal` (a JSON string holding a
  plain decimal). `?` marks a nullable field. "NOT VERIFIED" marks a fact the source did not settle.

---

## A. Conventions

### A.1 Base path, authentication and context

- Base path: `/api/v1/accounting` (`ApiPaths.kt`: `API_V1 = "/api/$VERSION"`, `VERSION = "v1"`,
  `Routes.ACCOUNTING = "/accounting"`). Each area adds a segment (section table in A.9).
- Every controller carries `@SecurityRequirement(name = "bearer-key")`.
- The caller is the **ambient request context**, never the body. Tenant routes resolve it through
  `AccountingContextLookup.requireTenantContext()` (`accounting/adapter/inbound/web/AccountingCaller.kt`):
  - no context at all: `422 accounting.no_active_context` (`RequestContextAccountingLookup.require`
    throws `InvalidOperationException`);
  - the platform organisation as active context: `403 tenant_context_required` (the platform's
    `WrongContext.tenantNotPlatform()`, detail "This route is restricted to non-platform tenant context.").
- Permission gate: `@PreAuthorize("hasAuthority('<code>')")` on the route. A missing authority is refused
  by the framework as `403` with the code `forbidden` (`ApiExceptionHandler`, `AccessDeniedException`).
  Service-level checks throw `MissingPermissionException` (`403`, code `forbidden`, detail
  "Missing permission: <code>."). Three families carry **no** coarse `@PreAuthorize` gate and are
  decided by the service from the caller's grants, by branch (see A.5): the posted-journal reads
  (`JournalController`), the reports and the account balance (`ReportController`,
  `TrialBalanceExportController`, `AccountBalanceController`). The manual-journal reads carry
  `journal.view` and the reconciliation reads carry `reconciliation.view`, as coarse gates.
- Some routes gate with `hasAnyAuthority` (posting-rule version cancel: `posting_rule.update` or
  `posting_rule.approve`).

### A.2 Envelopes

Two collection envelopes. Both are returned as JSON objects; the names below are the wire names.

**Offset page (`ApiPage<T>`, `common/web/api/ApiPage.kt`):**

| Wire field | Type                     | Notes     |
| ---------- | ------------------------ | --------- |
| `items`    | `T[]`                    |           |
| `page`     | object `ApiPageMetadata` | see below |

`page` (`ApiPageMetadata`): `number` (int, zero-based), `size` (int), `total_items` (long), `total_pages`
(int), `has_next` (bool), `has_previous` (bool). Verified by test assertions such as
`$.page.total_items` in `FiscalPeriodControllerTests`.

Query: `page` (int, zero-based, default `0`) and `size` (int, optional; default `25`, `1` to `100`).
A page beyond the last returns an empty `items` (verified for the fiscal-calendar reads, which offset in
`Long`, and for the `HistoryPage` reads, which offset past every row; not checked route by route for
the later-release areas). An out-of-range `page`/`size` is **not** the same problem on every offset
route (verified): `/fiscal-years` and `/fiscal-periods` answer `422 accounting.fiscal_calendar_page_invalid`
(`FiscalCalendarQueryService.requirePage`); the close-request list, the manual-journal revisions, the
exchange-rate and tolerance lists answer `422 accounting.history_page_invalid`
(`HistoryPage.requireBounded`). A non-integer `page`/`size` is `400 invalid_parameter` everywhere.

**Keyset page (`ApiKeysetPage<T>`, `common/web/api/ApiPage.kt`):**

| Wire field    | Type    | Notes                                                                  |
| ------------- | ------- | ---------------------------------------------------------------------- |
| `items`       | `T[]`   |                                                                        |
| `next_cursor` | string? | `null` on the last page; otherwise send it back as `cursor`            |
| `page_size`   | int     | the page size the server applied (after defaulting and clamping rules) |

No total and no page number (ADR 0051 decision 6; the accounting contract forbids `OFFSET`). Query:
`cursor` (string, optional; omit for the first page) and `size` (int, optional). Default page size
`25`, maximum `100`, minimum `1` (`application.yaml` lines 516-517, `FINAXIS_PAGINATION_DEFAULT_PAGE_SIZE`
and `FINAXIS_PAGINATION_MAX_PAGE_SIZE`). A `size` outside the range is refused by the service, with a
different problem per route (verified): `GET /gl-accounts` `422 accounting.gl_account_invalid_page_size`;
`GET /manual-journals` and `GET /journals` `400 invalid_parameter`; the ledger
`422 accounting.report_page_size_invalid`; the reconciliation runs `422 accounting.page_size_out_of_range`.

`next_cursor` semantics differ (verified): the journal search and the ledger read one row more than the
page, so `next_cursor` is non-null only when another row exists. `GET /gl-accounts` and
`GET /manual-journals` return a `next_cursor` whenever the page is **full** (`rows.size == size`), so
the request that follows can return an empty `items` with `next_cursor: null`; the frontend must treat
an empty page as the end, not an error.

Non-paged bounded lists use a named object with `items` only: `GlAccountAncestryResponse`,
`AccountRollupResponse` and `ExchangeRateBatchResponse` (sections B, F and G).

**JSON codec (verified, `ApiJsonCodec`):** `PropertyNamingStrategies.SNAKE_CASE` for every field (map
keys, such as `periods_by_status`'s and a reconciliation run's `detail`'s, are **not** renamed);
`FAIL_ON_UNKNOWN_PROPERTIES` is **enabled**, so a request body carrying a field the DTO does not
declare (for example `row_version` on a GL-account `PATCH`) is refused `400 invalid_json`. No
`@JsonInclude`/`NON_NULL` is configured, so a nullable response field is always **present**, as
`null` when empty, never absent.

### A.3 Dates and times

- **Dates are `dd-MM-yyyy` on the wire, in both directions.** The one codec `ApiJsonCodec`
  (`common/web/api/ApiJsonCodec.kt`) serialises every `LocalDate` with `ApiDateFormats.DATE`
  (`dd-MM-uuuu`, `ResolverStyle.STRICT`) and deserialises request-body dates the same way (a body date
  in ISO form is a `400 invalid_json`, from the decoder's `reportInputMismatch` path). Query parameters
  are parsed by `parseQueryDate` (`AccountingCaller.kt`), which returns `400 invalid_parameter` for any
  other shape, and the message names the parameter ("The from parameter must be a date as dd-MM-yyyy.").
  - Resolves **AG-6** for both queries and responses: responses are `dd-MM-yyyy`, not ISO.
  - Exception (not a date): the journal **search cursor** embeds an ISO `LocalDate` (A.8).
- **Datetimes** (`OffsetDateTime`, for example `posted_at`, `requested_at`, `decided_at`) serialise as
  ISO 8601 with an explicit offset (`ApiDateFormats.OFFSET_DATE_TIME` = `ISO_OFFSET_DATE_TIME`). The
  journal, lineage and manual-journal-revision DTOs convert a `UTC` instant with
  `atOffset(ZoneOffset.UTC)`, which `ISO_OFFSET_DATE_TIME` prints with offset `Z` (JDK formatter
  behaviour; not checked by a test run here). Other datetimes (close requests, exchange rates,
  tolerances, reconciliation runs) are `OffsetDateTime` values read from the store, whose offset is
  the driver's (NOT VERIFIED); the frontend must accept any ISO 8601 offset, not only `Z`.
- **Times** (`LocalTime`) are `HH:mm:ss` if any accounting field carries one (none was found in the
  accounting DTOs read here).

### A.4 Money

- Every amount is a **JSON string** holding a plain decimal, produced with `BigDecimal.toPlainString()`
  and never rescaled (`JournalApiDtos.kt`, `FiscalCalendarApiDtos.kt` `debit_total`/`credit_total`,
  statements and rates). A string is what the frontend must keep; it must not be parsed as a number.
- Scale is the stored scale of the value: `amount` on a journal line is the account-currency amount at
  its stored scale (the examples in the DTOs use six decimal places, `1000.000000`; the functional
  per-unit rate example uses ten, `129.5000000000`). The number of decimal places a given field carries
  is **NOT VERIFIED** beyond those examples; the frontend must accept any scale.
- Currency is always carried next to the amount. Currency codes are ISO 4217, three capital letters
  (`CURRENCY_CODE_PATTERN = "^[A-Z]{3}$"`); whether a code exists is decided by the service.
- Request amounts: NOT VERIFIED in this section; the manual-journal and posting-rule request tables
  (sections D and G) record the wire type of each amount field.

### A.5 Branch awareness

- A read that takes `branch_id` (journal search and get, trial balance, ledger, roll-up, statements,
  account balance) is decided by the service from the caller's grants: tenant-wide holders see all
  branches; a branch-scoped holder must name the branch and holds the view code at that branch
  (`JournalController` class comment, ADR 0051 decision 9). The posted-journal search without
  `branch_id` needs `journal.view` tenant-wide; with `branch_id` it needs `journal.view` at that branch,
  checked before the branch is looked up (`JournalQueryService.authorise`). A refusal is `403 forbidden`
  (`MissingPermissionException`, detail "Missing permission: journal.view."), not an empty page.
- A branch named in a request must belong to the organisation: `422 accounting.branch_not_in_organisation`
  (`BRANCH_NOT_IN_ORGANISATION`, thrown by `JournalQueries`, `LedgerReportingService`,
  `FinancialStatementService`, `ManualJournalService`, `ControlAccountReconciliationService`, all
  `InvalidOperationException`).

### A.6 Problem body

Every error is an RFC 9457 body (`common/web/api/ApiProblem.kt`):

| Wire field   | Type              | Notes                                                                   |
| ------------ | ----------------- | ----------------------------------------------------------------------- |
| `type`       | string            | `urn:finaxis:problem:<code>`                                            |
| `title`      | string            | HTTP reason phrase (for example "Conflict")                             |
| `status`     | int               | the HTTP status                                                         |
| `detail`     | string            | a safe sentence; it never echoes the rejected value                     |
| `instance`   | string            | the request path                                                        |
| `code`       | string            | the stable machine code (lower snake case, dots for a module namespace) |
| `request_id` | string            | the request id, also in the `X-Request-Id` response header              |
| `violations` | `ApiViolation[]`? | present for field validation only; each `{field, code, message}`        |

The status is fixed per exception class (`ApiProblemFactory.statusFor`): `ResourceNotFoundException` →
404, `ConflictException` → 409, `ForbiddenOperationException` (and `MissingPermissionException`) → 403,
`InvalidOperationException` → **422** (`UNPROCESSABLE_CONTENT`), `InvalidRequestException` → 400,
`RequestTooLargeException` → 413. Framework codes are listed in A.7.

The `status` of a given code is therefore the status of the exception that throws it. Section I lists,
for every accounting code, the exception class and the throw site.

### A.7 Framework and common problem codes

| `code`                            | HTTP | Raised by                                                                                                                                                                                                                                                              |
| --------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validation_failed`               | 400  | Bean validation on a body (`violations` filled), a body with no field to amend (`GlAccountController.update`, "At least one field is required."), a layout field that the kind does not allow (`FiscalYearLayoutRequest.requireConsistentFields`)                      |
| `invalid_json`                    | 400  | an unreadable body (`HttpMessageNotReadableException`), including a malformed date, a field the DTO does not declare, and an explicit `null` where the DTO sets `Nulls.FAIL`                                                                                           |
| `invalid_parameter`               | 400  | a malformed query or path value (`MethodArgumentTypeMismatchException`), a cursor the route cannot parse, a page parameter (`InvalidPageRequestException`), a domain value object rejected at the boundary                                                             |
| `missing_parameter`               | 400  | a required query parameter absent (`MissingServletRequestParameterException`): `from`/`to` on `GET /journals` and the ledger, `as_of` on the balance sheet, `fiscal_period_id` on the FX preview, `account_id` on the daily-balance rebuilds                           |
| `rate_limit_exceeded`             | 429  | `RateLimitFilter` (`Retry-After` header): `GET /accounting/reports/**` and `GET /accounting/journals` (the search only) use policy `accounting-report` (60 a minute by default); the CSV export uses `tenant-export` (5 a minute); other accounting GETs `tenant-read` |
| `invalid_idempotency_key`         | 400  | `Idempotency-Key` present more than once, or not a UUID (`IdempotencyKeyFilter`)                                                                                                                                                                                       |
| `request_body_too_large`          | 413  | body over the configured limit (`IdempotencyKeyFilter`)                                                                                                                                                                                                                |
| `forbidden`                       | 403  | a missing authority (`AccessDeniedException`) or `MissingPermissionException` (detail names the code)                                                                                                                                                                  |
| `platform_context_required`       | 403  | a platform route called without the platform context                                                                                                                                                                                                                   |
| `tenant_context_required`         | 403  | a tenant route called with no tenant context, or with the platform organisation                                                                                                                                                                                        |
| `idempotency_request_in_progress` | 409  | the same `Idempotency-Key` is still being processed (`IdempotencyExecutor`)                                                                                                                                                                                            |
| `idempotency_key_reused`          | 409  | the same key was used for a different request (actor, method, path or body hash differ) (`JooqIdempotencyStore`)                                                                                                                                                       |
| `accounting.no_active_context`    | 422  | no tenant or actor context at all (`RequestContextAccountingLookup.require`)                                                                                                                                                                                           |
| `accounting.context_mismatch`     | 403  | the posting or reversal context does not match the request (`AccountingContextLookup`, `PostingEngine`, `JournalReversalService`)                                                                                                                                      |
| `accounting.system_actor_refused` | 403  | a system actor performed a person-only act (`AccountingControls.requireAccountableActor`)                                                                                                                                                                              |
| `accounting.reason_too_long`      | 422  | a reason over 500 code points (`AccountingControls.MAX_REASON_LENGTH = 500`)                                                                                                                                                                                           |

`idempotency_*`: the `Idempotency-Key` header is **optional** on every mutation (`IdempotencyKeyFilter`
`IDEMPOTENCY_KEY_HEADER = "Idempotency-Key"`); when absent the server generates one and echoes it in the
response header of the same name. A replay of a completed request returns the stored response
(`IdempotencyExecutor`: `Replay` → the stored body, marked `replayed`). The frontend mints one key per
form open and forwards it (AGENTS.md).

### A.8 Cursor kinds and their semantics per route

| Route (area)                                     | Cursor type                                                                                                              | Bound to caller?                                                        | Bound to `size`?                                                                                                                        | Malformed / foreign cursor                                                                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /gl-accounts`                               | plain: the last account **code** of the previous page (`AccountCode`)                                                    | no                                                                      | no                                                                                                                                      | `400 invalid_parameter`, "The cursor is not valid." (`parseGlAccountCursor`); a code that parses but is absent resumes after it (verified: the store filters `account_code > cursor`) |
| `GET /accounting/journals` (search)              | plain: `<ISO date>.<uuid>` (`formatJournalCursor` = `"${postingDate}.${id}"`)                                            | no                                                                      | no                                                                                                                                      | `400 invalid_parameter` (`parseJournalCursor`): not two dot-separated parts, not an ISO date, not a canonical uuid                                                                    |
| `GET /manual-journals`                           | plain: the last manual-journal **uuid** (`parseUuidCursor`)                                                              | no                                                                      | no                                                                                                                                      | `400 invalid_parameter` for a non-canonical uuid                                                                                                                                      |
| `GET /control-accounts/{id}/reconciliation-runs` | plain: the last run **uuid** (`parseUuidCursor`)                                                                         | no                                                                      | no                                                                                                                                      | `400 invalid_parameter`                                                                                                                                                               |
| `GET /posting-rules`                             | plain: the last rule **code** (`^[A-Za-z0-9._-]{1,64}$`)                                                                 | no                                                                      | no                                                                                                                                      | `400 invalid_parameter`, "The cursor is not valid." (`parsePostingRuleCursor`)                                                                                                        |
| `GET /posting-rules/{id}/versions`               | plain: the **lowest version number** of the previous page (int > 0)                                                      | no                                                                      | no                                                                                                                                      | `400 invalid_parameter` (`parsePostingRuleVersionCursor`)                                                                                                                             |
| `GET /reports/gl-accounts/{id}/ledger`           | **sealed**, HMAC-SHA256, `v1.<payload>.<mac>` (`LedgerPageCursors`), purpose label `finaxis.accounting.ledger-cursor.v2` | **yes**: organisation, actor, account, branch and window are all sealed | the window is sealed; `size` is not part of the seal (verified: `LedgerPageScope` holds organisation, actor, account, branch, from, to) | `422 accounting.report_cursor_invalid` (a bad MAC, another caller's, another window, or an expired one); `422 accounting.report_cursor_stale` when the ledger changed since the page  |

Sealed-cursor lifetime: `finaxis.accounting.ledger-cursor.ttl`, default **30 minutes**
(`LedgerCursorProperties.DEFAULT_TTL = Duration.ofMinutes(30)`). A cursor older than the TTL is refused
as invalid (`REPORT_CURSOR_INVALID`), the same message as a forged one (`LedgerPageCursors`: "Every
refusal is the same `REPORT_CURSOR_INVALID`").

Status of a bad cursor, summary: **every keyset route answers a malformed cursor with `400
invalid_parameter` except the sealed ledger cursor, which answers `422`**. The frontend rule in the
design (a cursor the backend rejects falls back to the first page, with a note) applies to all of them.

### A.9 Route prefixes by area

| Area                                | Prefix (under `/api/v1`)                                                                                | Controller                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Chart of accounts                   | `/accounting/gl-accounts`                                                                               | `GlAccountController`                                                   |
| Account balance                     | `/accounting/gl-accounts/{id}/balance`                                                                  | `AccountBalanceController`                                              |
| Fiscal years                        | `/accounting/fiscal-years`                                                                              | `FiscalCalendarController`                                              |
| Fiscal periods and close requests   | `/accounting/fiscal-periods…`, `/accounting/fiscal-period-close-requests…`                              | `FiscalPeriodController`                                                |
| Posting rules                       | `/accounting/posting-rules`                                                                             | `PostingRuleController`                                                 |
| Posting-rule versions               | `/accounting/posting-rule-versions`                                                                     | `PostingRuleVersionController`                                          |
| Manual journals                     | `/accounting/manual-journals`                                                                           | `ManualJournalController`                                               |
| Posted journals                     | `/accounting/journals`                                                                                  | `JournalController`                                                     |
| Control accounts and reconciliation | `/accounting/control-accounts/{id}/reconciliation-runs`, `/accounting/reconciliation-runs/{id}/resolve` | `ControlAccountReconciliationController`, `ReconciliationRunController` |
| Daily-balance rebuilds              | `/accounting/daily-balance-rebuilds`                                                                    | `DailyBalanceRebuildController`                                         |
| Reports                             | `/accounting/reports/…`                                                                                 | `ReportController`, `TrialBalanceExportController`                      |
| Exchange rates                      | `/accounting/exchange-rates`                                                                            | `ExchangeRateController`                                                |
| Exchange-rate tolerances            | `/accounting/exchange-rate-tolerances`                                                                  | `ExchangeRateToleranceController`                                       |
| FX revaluation                      | `/accounting/fx-revaluations`                                                                           | `FxRevaluationController`                                               |

---

## B. Chart of accounts (`GlAccountController`, `/api/v1/accounting/gl-accounts`)

### B.1 Routes

| Method  | Path                           | Permission                | Idempotent | Request body                                                                                                             | Success                                                                                   | Problem codes (status)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------- | ------------------------------ | ------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/gl-accounts`                 | `gl_account.view`         | no         | none. Query: `cursor`, `size`, `control` (bool)                                                                          | `200` `ApiKeysetPage<GlAccountResponse>`                                                  | `400 invalid_parameter` (cursor not a code, `control` not a bool); `422 accounting.gl_account_invalid_page_size`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`   | `/gl-accounts/{id}`            | `gl_account.view`         | no         | none                                                                                                                     | `200` `GlAccountResponse`                                                                 | `404 accounting.gl_account_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET`   | `/gl-accounts/{id}/ancestry`   | `gl_account.view`         | no         | none                                                                                                                     | `200` `GlAccountAncestryResponse` `{items}`, root first, excluding the account; not paged | `404 accounting.gl_account_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST`  | `/gl-accounts`                 | `gl_account.create`       | yes        | `CreateGlAccountRequest`                                                                                                 | `201` `GlAccountResponse`, `Location: /api/v1/accounting/gl-accounts/{id}`                | `400 validation_failed`; `400 invalid_parameter` (a code `AccountCode` refuses); `404 accounting.gl_account_invalid_parent`; `422 accounting.currency_invalid` (a `currency_code` the JDK does not know or that has no minor unit, verified: `GlAccountCurrencyPolicy.currencyFor` → `MoneyPolicy.requireSettlementCurrency`); `409 accounting.functional_currency_unavailable` (no `currency_code` and no functional currency); the hierarchy codes in B.4; `409 accounting.gl_account_duplicate_code`; `409 accounting.gl_account_designation_taken`; `409 accounting.control_account_duplicate`; `422 accounting.control_account_invalid`; `422 accounting.gl_account_designation_invalid`; `422 accounting.gl_account_monetary_class_invalid`; `422 accounting.profit_and_loss_account_currency_not_functional` (currency/designation refusals are the controller's `422` per its OpenAPI; the source codes are these) |
| `PATCH` | `/gl-accounts/{id}`            | `gl_account.update`       | yes        | `UpdateGlAccountRequest` (every field optional; empty body → `400 validation_failed`, "At least one field is required.") | `200` `GlAccountResponse`                                                                 | `404 accounting.gl_account_not_found`; `403 accounting.gl_account_not_the_maker` (a `DRAFT` is amended by its author only, `requireAuthor`); `409 accounting.gl_account_not_amendable`; `409 accounting.gl_account_stale`; `409 accounting.gl_account_duplicate_code`; `409 accounting.gl_account_designation_taken`; `409 accounting.gl_account_monetary_flag_fixed`; `409 accounting.control_account_has_history`; `409 accounting.gl_account_position_frozen`; `422` the hierarchy, currency, designation and control codes listed in B.4                                                                                                                                                                                                                                                                                                                                                                               |
| `POST`  | `/gl-accounts/{id}/submit`     | `gl_account.submit`       | yes        | optional `GlAccountTransitionRequest`                                                                                    | `200` `GlAccountResponse`                                                                 | `403 accounting.gl_account_not_the_maker` (only the author submits); `422 accounting.reason_too_long`; `404`; `409 accounting.gl_account_transition_not_allowed`; `409 accounting.gl_account_concurrent_change`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST`  | `/gl-accounts/{id}/approve`    | `gl_account.approve`      | yes        | optional `GlAccountTransitionRequest`                                                                                    | `200` `GlAccountResponse`, now `ACTIVE`                                                   | `403 accounting.gl_account_self_approval` (neither the author nor the latest submitter; also when no submission is recorded); `403 accounting.system_actor_refused`; `422 accounting.reason_too_long`; `404`; `409 accounting.gl_account_transition_not_allowed`; `409 accounting.gl_account_concurrent_change`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST`  | `/gl-accounts/{id}/reject`     | `gl_account.approve`      | yes        | `GlAccountTransitionRequest` with `reason` (required)                                                                    | `200` `GlAccountResponse`, back to `DRAFT`                                                | `422 accounting.gl_account_reason_required`; `422 accounting.reason_too_long`; `404`; `409 accounting.gl_account_transition_not_allowed`; `409 accounting.gl_account_concurrent_change`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST`  | `/gl-accounts/{id}/deactivate` | `gl_account.deactivate`   | yes        | `GlAccountTransitionRequest` with `reason` (required)                                                                    | `200` `GlAccountResponse`, `INACTIVE`                                                     | `422 accounting.gl_account_reason_required`; `422 accounting.reason_too_long`; `403 accounting.gl_account_self_approval` (the person who approved the account cannot deactivate it); `403 accounting.system_actor_refused`; `409 accounting.gl_account_has_children`; `409 accounting.gl_account_has_open_drafts`; `409 accounting.gl_account_has_open_position`; `409 accounting.gl_account_referenced_by_active_rule`; `409 accounting.fx_revaluation_account_in_use`; `409 accounting.fx_rounding_account_in_use`; `409 accounting.gl_account_transition_not_allowed`; `404`                                                                                                                                                                                                                                                                                                                                            |
| `POST`  | `/gl-accounts/{id}/cancel`     | `accounting_draft.cancel` | yes        | `GlAccountTransitionRequest` with `reason` (**always** required)                                                         | `200` `GlAccountResponse`, `CANCELLED`                                                    | `403 forbidden` (break-glass `accounting_draft.cancel` re-checked by the service); `422 accounting.draft_cancel_reason_required`; `422 accounting.draft_cancel_reason_too_long`; `403 accounting.system_actor_refused`; `409 accounting.gl_account_transition_not_allowed`; `404`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Notes:

- The permission of each mutation is the `@PreAuthorize` code. The **view pair** that the platform
  pairs with a mutation (`withViews` in the frontend's `permission-views.ts`) is a frontend concern and
  is not in the controller; the design's catalogue decides it (NOT VERIFIED here).
- `POST /gl-accounts/{id}/cancel` is the break-glass act (`accounting_draft.cancel`, "a reason"); the
  reason is required on **every** call, whoever authored the draft
  (`AccountingControls.requireStrandedDraftCancellation` calls `requireReason` unconditionally; the
  detail text "Cancelling another author's draft requires a reason." is only wording). The author has
  no cancel of their own for a GL account. Only a `DRAFT` is cancelled; a `PENDING_APPROVAL` account is
  first rejected back to `DRAFT`.
- A mutation's response is read back through the gated `get`, so it is the account as it now stands.
- The Kotlin property `isMonetary`/`isControlAccount`/`isContraAccount` serialise with the `is_` prefix
  on the wire (`is_contra_account`, `is_control_account`, `is_monetary`, verified by test assertions
  `$.items[0].is_contra_account` and `$.items[0].is_control_account` in the accounting controller tests).

### B.2 `GET /gl-accounts` query

| Parameter | Type   | Meaning                                                                                         |
| --------- | ------ | ----------------------------------------------------------------------------------------------- |
| `cursor`  | string | the `next_cursor` of the previous page: the last account **code** returned, exactly as returned |
| `size`    | int    | page size, `1` to `100`, default `25` (`ChartOfAccountsService`, `pagination`)                  |
| `control` | bool   | `true`: only control accounts; `false`: only the others; absent: all                            |
| `q`       | string | 1 to 100 characters: accounts whose code starts with it or whose name contains it, in any case  |

`status`, `account_class`, `account_usage`, `currency_code` and `balance_watch` each keep the accounts with that one value. Every filter
given must match, and a value the platform doesn't know is `400 invalid_parameter`. `GET /manual-journals` takes `branch_id` and `q` (a part
of the title, or the start of the external reference) beside its status and dates, and `GET /journals` takes `entry_type`.

Cancelled drafts are not listed. The order is code order.

### B.3 Request and response fields

**`CreateGlAccountRequest`** (`POST /gl-accounts`):

| Wire field               | Type                    | Required                                                        | Rules                                                                                                   |
| ------------------------ | ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `code`                   | string                  | yes                                                             | 1 to 32 chars (`AccountCode.MAX_LENGTH = 32`); `^[A-Za-z0-9._-]+$`                                      |
| `name`                   | string                  | yes                                                             | non-blank, at most 200 (`GL_ACCOUNT_NAME_MAX_LENGTH`)                                                   |
| `account_class`          | `AccountClass`          | yes                                                             |                                                                                                         |
| `usage`                  | `AccountUsage`          | yes                                                             |                                                                                                         |
| `parent_account_id`      | uuid?                   | no                                                              | absent or null: root                                                                                    |
| `description`            | string?                 | no                                                              | at most 1000; a blank value is stored as null                                                           |
| `is_contra_account`      | bool                    | no                                                              | default `false`                                                                                         |
| `manual_posting_allowed` | bool                    | no                                                              | default `false`                                                                                         |
| `is_control_account`     | bool                    | no                                                              | default `false`                                                                                         |
| `control_subledger_kind` | `ControlSubledgerKind`? | no                                                              |                                                                                                         |
| `currency_code`          | string?                 | no `^[A-Z]{3}$`; absent: the organisation's functional currency |
| `designation`            | `GlAccountDesignation`? | no                                                              | at most one live account holds each                                                                     |
| `is_monetary`            | bool?                   | no                                                              | absent: `true` for an asset or liability, `false` otherwise; only an asset or liability can be monetary |

**`UpdateGlAccountRequest`** (`PATCH /gl-accounts/{id}`): every field optional; an absent field is left
unchanged. Five fields are `Optional<>` carriers and tell absent from an explicit `null` (four clear,
`currency_code` refuses); for every other field an explicit `null` is the same as absent. There is no
`row_version` in the body (sending one is `400 invalid_json`). A body that changes nothing is accepted
and writes nothing (`200`, no row-version move):

| Wire field               | Type                    | Absent    | Explicit `null`                                            |
| ------------------------ | ----------------------- | --------- | ---------------------------------------------------------- |
| `description`            | string?                 | unchanged | clears it (a blank value also clears)                      |
| `parent_account_id`      | uuid?                   | unchanged | moves the account to the root of the chart                 |
| `control_subledger_kind` | `ControlSubledgerKind`? | unchanged | clears it                                                  |
| `designation`            | `GlAccountDesignation`? | unchanged | clears it (changes only while the account is a draft)      |
| `currency_code`          | string                  | unchanged | **refused**, `400 validation_failed` ("cannot be cleared") |

Other fields: `code` (string, same rule as create, at most 32), `name` (non-blank, at most 200), `usage`
(`AccountUsage`), `manual_posting_allowed` (bool), `is_control_account` (bool), `currency_code`
(`^[A-Z]{3}$`; changes only while the account is a draft), `is_monetary` (bool; changes while a draft, and
on an active account until its first revaluation). What each status accepts (verified,
`ChartOfAccountsService.validateAmendment`/`requireAmendable`): `DRAFT` anything, by its author only
(`403 accounting.gl_account_not_the_maker`); `PENDING_APPROVAL` nothing; `ACTIVE` only `name`,
`description` and `is_monetary` (a moved parent is `409 accounting.gl_account_position_frozen`, anything
else `409 accounting.gl_account_not_amendable`); `INACTIVE` only releasing the control classification
(`is_control_account: false` / `control_subledger_kind: null`) when nothing was posted to it;
`CANCELLED` nothing (`409 accounting.gl_account_not_amendable`). A change of `code`, `account_class` or
`usage` on an account with children or posted lines is `422 accounting.gl_account_structurally_immutable`.

**`GlAccountTransitionRequest`** (submit, approve, reject, deactivate, cancel): `reason` (string?, at most
500 code points). The wire type carries no constraint; the service owns which acts require a reason and
answers a missing or over-long one with a `DENIED` audit row.

**`GlAccountResponse`** (`200`/`201` of every account route):

| Wire field               | Type                    | Notes                                                  |
| ------------------------ | ----------------------- | ------------------------------------------------------ |
| `id`                     | uuid                    |                                                        |
| `code`                   | string                  |                                                        |
| `name`                   | string                  |                                                        |
| `account_class`          | `AccountClass`          |                                                        |
| `usage`                  | `AccountUsage`          |                                                        |
| `status`                 | `GlAccountStatus`       |                                                        |
| `normal_balance`         | `NormalBalance`         | derived from the class and `is_contra_account`         |
| `parent_account_id`      | uuid?                   |                                                        |
| `description`            | string?                 |                                                        |
| `is_contra_account`      | bool                    |                                                        |
| `manual_posting_allowed` | bool                    |                                                        |
| `is_control_account`     | bool                    |                                                        |
| `control_subledger_kind` | `ControlSubledgerKind`? |                                                        |
| `currency_code`          | string (3 letters)      | the settlement currency; never null in the response    |
| `designation`            | `GlAccountDesignation`? |                                                        |
| `is_monetary`            | bool                    |                                                        |
| `status_reason`          | string?                 | the reason of the latest transition, when there is one |
| `row_version`            | long                    | the row version; not a request field                   |

**`GlAccountAncestryResponse`**: `{ "items": GlAccountResponse[] }`, root first, not including the
account itself, bounded by the chart's maximum depth (`ChartHierarchyPolicy.MAX_DEPTH = 6`).

### B.4 Enums

| Enum                   | Values (wire, as in the source)                                                                                                             | Source                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `AccountClass`         | `ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE`                                                                                         | `domain/GlAccountModel.kt`  |
| `AccountUsage`         | `HEADER`, `POSTABLE`                                                                                                                        | `domain/GlAccountModel.kt`  |
| `NormalBalance`        | `DEBIT`, `CREDIT`                                                                                                                           | `domain/GlAccountModel.kt`  |
| `GlAccountStatus`      | `DRAFT`, `PENDING_APPROVAL`, `ACTIVE`, `INACTIVE`, `CANCELLED`                                                                              | `domain/GlAccountModel.kt`  |
| `GlAccountDesignation` | `FX_ROUNDING`, `FX_REVALUATION`                                                                                                             | `domain/GlAccountModel.kt`  |
| `ControlSubledgerKind` | `SAVINGS_DEPOSITS`, `SHARE_CAPITAL`, `LOAN_PRINCIPAL`, `ACCRUED_INTEREST_RECEIVABLE`, `ACCRUED_INTEREST_PAYABLE`, `TELLER_CASH`, `SUSPENSE` | `SubledgerProofProvider.kt` |

No route lists the enums (AG-5). Unknown values are a backend change; the frontend tolerates them on read.

Errors from the chart's rules (all from the services named in the source column):

| `code`                                                       | HTTP | Source                                                                                                                                                       |
| ------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `accounting.gl_account_not_found`                            | 404  | `ChartOfAccountsService`, `GlAccountLifecycleService`                                                                                                        |
| `accounting.gl_account_invalid_parent`                       | 404  | `ChartOfAccountsService` (a missing parent: thrown as not-found)                                                                                             |
| `accounting.gl_account_invalid_page_size`                    | 422  | `ChartOfAccountsService` (a `size` outside `1`-`100`). **Note:** the controller's OpenAPI says `400`; the service throws `422`. The runtime status is `422`. |
| `accounting.gl_account_stale`                                | 409  | `ChartOfAccountsService` (row version moved)                                                                                                                 |
| `accounting.gl_account_not_amendable`                        | 409  | `ChartOfAccountsService`                                                                                                                                     |
| `accounting.gl_account_duplicate_code`                       | 409  | `ChartOfAccountsService`                                                                                                                                     |
| `accounting.gl_account_designation_taken`                    | 409  | `ChartOfAccountsService`, `GlAccountCurrencyPolicy`                                                                                                          |
| `accounting.gl_account_monetary_flag_fixed`                  | 409  | `GlAccountCurrencyPolicy`                                                                                                                                    |
| `accounting.gl_account_position_frozen`                      | 409  | `ChartOfAccountsService`, `ChartHierarchyPolicy` (the account has a posted position)                                                                         |
| `accounting.control_account_duplicate`                       | 409  | `ChartOfAccountsService` (one control account per sub-ledger kind and currency)                                                                              |
| `accounting.control_account_has_history`                     | 409  | `ChartOfAccountsService`                                                                                                                                     |
| `accounting.gl_account_header_not_postable`                  | 422  | `ChartOfAccountsService` (a header account cannot take a posting)                                                                                            |
| `accounting.control_account_invalid`                         | 422  | `ChartOfAccountsService`                                                                                                                                     |
| `accounting.gl_account_designation_invalid`                  | 422  | `GlAccountCurrencyPolicy`                                                                                                                                    |
| `accounting.gl_account_monetary_class_invalid`               | 422  | `GlAccountCurrencyPolicy` (monetary only for asset or liability)                                                                                             |
| `accounting.profit_and_loss_account_currency_not_functional` | 422  | `GlAccountCurrencyPolicy` (income and expense accounts in the functional currency)                                                                           |
| `accounting.gl_account_hierarchy_cycle`                      | 422  | `ChartHierarchyPolicy` (a parent that is already a descendant)                                                                                               |
| `accounting.gl_account_hierarchy_too_deep`                   | 422  | `ChartHierarchyPolicy` (over `MAX_DEPTH = 6`)                                                                                                                |
| `accounting.gl_account_class_mismatch`                       | 422  | `ChartHierarchyPolicy` (a child's class must match its parent's)                                                                                             |
| `accounting.gl_account_parent_not_active`                    | 422  | `ChartHierarchyPolicy`                                                                                                                                       |
| `accounting.gl_account_structurally_immutable`               | 422  | `ChartHierarchyPolicy` (code, class or usage changed while it has children)                                                                                  |
| `accounting.gl_account_self_approval`                        | 403  | `GlAccountLifecycleService`                                                                                                                                  |
| `accounting.gl_account_not_the_maker`                        | 403  | `GlAccountLifecycleService`                                                                                                                                  |
| `accounting.gl_account_reason_required`                      | 422  | `GlAccountLifecycleService` (reject, deactivate, and reason-bearing cancels)                                                                                 |
| `accounting.gl_account_transition_not_allowed`               | 409  | `GlAccountLifecycleService`                                                                                                                                  |
| `accounting.gl_account_concurrent_change`                    | 409  | `GlAccountLifecycleService`                                                                                                                                  |
| `accounting.gl_account_has_children`                         | 409  | `GlAccountDeactivationPolicy`                                                                                                                                |
| `accounting.gl_account_has_open_drafts`                      | 409  | `GlAccountDeactivationPolicy` (a draft or pending manual journal with a line on it)                                                                          |
| `accounting.gl_account_has_open_position`                    | 409  | `GlAccountDeactivationPolicy`                                                                                                                                |
| `accounting.gl_account_referenced_by_active_rule`            | 409  | `GlAccountDeactivationPolicy` (a leg of an approved posting-rule version)                                                                                    |
| `accounting.fx_revaluation_account_in_use`                   | 409  | `GlAccountDeactivationPolicy` (the `FX_REVALUATION` designated account)                                                                                      |
| `accounting.fx_rounding_account_in_use`                      | 409  | `GlAccountDeactivationPolicy` (the `FX_ROUNDING` designated account)                                                                                         |
| `accounting.fx_revaluation_account_restricted`               | 422  | `GlAccountPostingPolicy` (the designated FX account cannot be posted to manually)                                                                            |
| `accounting.account_not_postable`                            | 422  | `GlAccountPostingPolicy` (a header, inactive or non-manual account on a manual line)                                                                         |
| `accounting.draft_cancel_reason_required`                    | 422  | `AccountingControls`                                                                                                                                         |
| `accounting.draft_cancel_reason_too_long`                    | 422  | `AccountingControls`                                                                                                                                         |
| `accounting.system_actor_refused`                            | 403  | `AccountingControls`                                                                                                                                         |
| `accounting.reason_too_long`                                 | 422  | `AccountingControls`, over 500 code points                                                                                                                   |
| `invalid_parameter` (cursor, `control`)                      | 400  | `AccountingCaller.kt` (`parseGlAccountCursor`)                                                                                                               |
| `validation_failed`                                          | 400  | the body validation and the empty-patch check                                                                                                                |

The `422` for the currency and designation refusals on **create** is what the controller's OpenAPI
states; the source codes are the ones above (`GlAccountCurrencyPolicy`). A create with a well-shaped but
unknown (or minor-unit-less, such as `XXX`) `currency_code` is `422 accounting.currency_invalid`
(verified: `GlAccountCurrencyPolicy.currencyFor` → `MoneyPolicy.requireSettlementCurrency`). A create
with no `currency_code` for a tenant with no functional currency is
`409 accounting.functional_currency_unavailable` (`GlAccountCurrencyPolicy.functionalCurrencyOf`).

---

## C. Fiscal calendar and periods

Three controllers: `FiscalCalendarController` (`/accounting/fiscal-years`),
`FiscalPeriodController` (`/accounting/fiscal-periods`, `/accounting/fiscal-period-close-requests`,
and the close-request sub-route under a period).

### C.1 Routes

| Method | Path                                          | Permission             | Idempotent | Request body                                                                          | Success                                                                                                                                                                                     | Problem codes (status)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | --------------------------------------------- | ---------------------- | ---------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/fiscal-years`                               | `fiscal_period.view`   | no         | none. Query: `page` (default 0), `size`                                               | `200` `ApiPage<FiscalYearResponse>`, newest first                                                                                                                                           | `400 invalid_parameter`; `422 accounting.fiscal_calendar_page_invalid`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/fiscal-years/{id}`                          | `fiscal_period.view`   | no         | none                                                                                  | `200` `FiscalYearResponse`                                                                                                                                                                  | `404 accounting.fiscal_period_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST` | `/fiscal-years`                               | `fiscal_period.open`   | yes        | `CreateFiscalYearRequest`                                                             | `201` `FiscalYearResponse`                                                                                                                                                                  | `400 validation_failed`; `409 accounting.fiscal_year_code_taken`; `409 accounting.fiscal_year_overlaps`; `409 accounting.fiscal_calendar_conflict`; `422 accounting.fiscal_year_identity_invalid`; `422 accounting.fiscal_calendar_bounds_invalid`; `422 accounting.fiscal_calendar_period_count_invalid`; `422 accounting.fiscal_period_not_contiguous`; `422 accounting.fiscal_period_too_long`; `422 accounting.fiscal_year_too_long`; `422 accounting.fiscal_period_name_invalid`; `422 accounting.fiscal_period_outside_year` |
| `POST` | `/fiscal-years/{id}/periods`                  | `fiscal_period.open`   | yes        | `AddFiscalPeriodRequest`                                                              | `201` `FiscalPeriodResponse`                                                                                                                                                                | `404 accounting.fiscal_period_not_found` (the year); `409 accounting.fiscal_calendar_conflict`; `422` the planner codes above (period too long, not contiguous, outside the year, name invalid); `400 validation_failed`                                                                                                                                                                                                                                                                                                           |
| `GET`  | `/fiscal-periods`                             | `fiscal_period.view`   | no         | none. Query: `fiscal_year_id` (uuid), `status` (`FiscalPeriodStatus`), `page`, `size` | `200` `ApiPage<FiscalPeriodResponse>` in date order                                                                                                                                         | `404 accounting.fiscal_period_not_found` (an unknown `fiscal_year_id`); `422 accounting.fiscal_calendar_page_invalid`; `400 invalid_parameter`                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET`  | `/fiscal-periods/{id}`                        | `fiscal_period.view`   | no         | none                                                                                  | `200` `FiscalPeriodResponse`                                                                                                                                                                | `404 accounting.fiscal_period_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`  | `/fiscal-periods/{id}/close-evidence`         | `fiscal_period.view`   | no         | none                                                                                  | `200` `FiscalPeriodCloseEvidenceResponse`; `204` (no body) when the period was never closed                                                                                                 | `404 accounting.fiscal_period_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`  | `/fiscal-periods/{id}/close-readiness`        | `fiscal_period.view`   | no         | none. Query: `before_period_end` (default false)                                      | `200` `{ready, problems: [{code, detail}]}`: everything that would refuse the close of an `OPEN` period now, in the order the close checks; `409` for any other status. It stops no request |
| `POST` | `/fiscal-periods/{id}/open`                   | `fiscal_period.open`   | yes        | none                                                                                  | `200` `FiscalPeriodResponse`                                                                                                                                                                | `404`; `409 accounting.fiscal_period_already_in_state`; `409 accounting.fiscal_period_transition_not_allowed`; `409 accounting.fiscal_period_locked`; `409 accounting.fiscal_period_state_change_failed`                                                                                                                                                                                                                                                                                                                           |
| `POST` | `/fiscal-periods/{id}/close`                  | `fiscal_period.close`  | yes        | optional `FiscalPeriodCloseActRequest` (reason **required**)                          | `200` `FiscalPeriodResponse` (`CLOSED`)                                                                                                                                                     | `422 accounting.fiscal_period_reason_required`; `422 accounting.reason_too_long`; `409 accounting.fiscal_period_close_requires_approval` (the tenant requires a request and approval); `409 accounting.fiscal_period_close_request_pending` (verified: a direct close of a period with a pending request is refused first, `establishDirectClose`, whatever the switch); the readiness codes in C.5; `404`; `409 accounting.fiscal_period_transition_not_allowed`; `409 accounting.fiscal_period_locked`                           |
| `POST` | `/fiscal-periods/{id}/reopen`                 | `fiscal_period.reopen` | yes        | optional `FiscalPeriodReasonRequest` (reason **required**)                            | `200` `FiscalPeriodResponse` (`OPEN`)                                                                                                                                                       | `403 forbidden` (break-glass `fiscal_period.reopen`); `422 accounting.fiscal_period_reason_required`; `422 accounting.reason_too_long`; `403 accounting.fiscal_period_self_approval` (a person other than the last closer); `409 accounting.fiscal_period_transition_not_allowed`; `409 accounting.fiscal_period_locked`; `404`                                                                                                                                                                                                    |
| `POST` | `/fiscal-periods/{id}/lock`                   | `fiscal_period.lock`   | yes        | optional `FiscalPeriodReasonRequest` (reason **required**)                            | `200` `FiscalPeriodResponse` (`LOCKED`)                                                                                                                                                     | `403 forbidden` (break-glass `fiscal_period.lock`); `422 accounting.fiscal_period_reason_required`; `422 accounting.reason_too_long`; `403 accounting.fiscal_period_self_approval`; `409 accounting.fiscal_period_transition_not_allowed`; `409 accounting.fiscal_period_locked`; `404`                                                                                                                                                                                                                                            |
| `POST` | `/fiscal-periods/{id}/close-requests`         | `fiscal_period.close`  | yes        | optional `FiscalPeriodCloseActRequest` (reason **required**)                          | `201` `FiscalPeriodCloseRequestResponse` (`PENDING`)                                                                                                                                        | `422 accounting.fiscal_period_reason_required`; `422 accounting.fiscal_period_close_reason_too_long`; `403 accounting.system_actor_refused`; `409 accounting.fiscal_period_close_request_pending` (one pending request per period); `409 accounting.fiscal_period_lock_timeout`; `409 accounting.fiscal_period_transition_not_allowed`; `409 accounting.fiscal_period_locked`; `404`                                                                                                                                               |
| `GET`  | `/fiscal-periods/{id}/close-requests`         | `fiscal_period.view`   | no         | none. Query: `page`, `size`                                                           | `200` `ApiPage<FiscalPeriodCloseRequestResponse>`, newest first                                                                                                                             | `404`; `422 accounting.history_page_invalid` (page or size out of range, `HistoryPage.requireBounded`); `400 invalid_parameter` (non-integer)                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST` | `/fiscal-period-close-requests/{id}/approve`  | `fiscal_period.close`  | yes        | none                                                                                  | `200` `FiscalPeriodResponse` (the period is now `CLOSED`)                                                                                                                                   | `403 accounting.fiscal_period_close_self_approval` (the requester cannot approve); `404 accounting.fiscal_period_close_request_not_found`; `409 accounting.fiscal_period_close_request_not_pending`; the readiness codes in C.5; `409 accounting.fiscal_period_locked`                                                                                                                                                                                                                                                             |
| `POST` | `/fiscal-period-close-requests/{id}/reject`   | `fiscal_period.close`  | yes        | optional `FiscalPeriodReasonRequest` (reason **required**)                            | `200` `FiscalPeriodCloseRequestResponse` (`REJECTED`)                                                                                                                                       | `422 accounting.fiscal_period_reason_required`; `422 accounting.fiscal_period_close_reason_too_long`; `403 accounting.fiscal_period_close_self_approval`; `404`; `409 accounting.fiscal_period_close_request_not_pending`                                                                                                                                                                                                                                                                                                          |
| `POST` | `/fiscal-period-close-requests/{id}/withdraw` | `fiscal_period.close`  | yes        | none                                                                                  | `200` `FiscalPeriodCloseRequestResponse` (`WITHDRAWN`)                                                                                                                                      | `403 accounting.fiscal_period_close_not_the_requester`; `404`; `409 accounting.fiscal_period_close_request_not_pending`                                                                                                                                                                                                                                                                                                                                                                                                            |

Notes on C.1:

- The close routes take an optional body; the service requires the reason, so a body without it is the
  `422`. The wire body is `{ "reason": "...", "close_before_period_end": false }`.
- `close-evidence` returns `204` with no body when the period has never been closed (the controller's
  `ApiResponse 204`); the frontend must not parse a body there.
- `fiscal-periods/{id}/close-requests`: the 404 for an unknown period is `accounting.fiscal_period_not_found`.
- The **maker-checker switch** (`require_maker_checker_for_period_close`, design "Settled" section) is a
  tenant setting read by `FiscalPeriodLifecycleService`: with it on, a direct `close` is refused with
  `409 accounting.fiscal_period_close_requires_approval` and the close is requested instead. Verified:
  the key is `require_maker_checker_for_period_close` (`TenantSettingCatalog.MAKER_CHECKER_PERIOD_CLOSE_KEY`,
  `BOOLEAN`, not sensitive), and it is **on only when the stored value is the literal `"true"`**
  (`MakerCheckerPolicy.requiredForPeriodClose`); unset means off.
- `accounting.fiscal_period_reconciliation_break` is raised only when the deployment property
  `finaxis.accounting.close-requires-no-reconciliation-break` is `true`; its default is `false`
  (`application.yaml`), so by default a reconciliation break does not block a close.
- There is **no** `GET /fiscal-period-close-requests/{id}` route, although the `201` of
  `POST /fiscal-periods/{id}/close-requests` sets `Location: /api/v1/accounting/fiscal-period-close-requests/{id}`;
  a single request is read from the period's list. There is no tenant-wide list of pending close
  requests either (an approvals queue must walk the periods).
- Reopen and lock are break-glass (`AccountingControls.requireBreakGlass`); their service-level
  refusal is `403 forbidden` ("Missing permission: fiscal_period.reopen." / `.lock`).

- `close-readiness` ignores `before_period_end` for a year's last period, as the close does.

### C.2 Request bodies

**`CreateFiscalYearRequest`**: `code` (string, required, at most 32; e.g. `FY2027`), `name` (string,
required, at most 100), `layout` (`FiscalYearLayoutRequest`, required).

**`FiscalYearLayoutRequest`** (one flat object; `kind` decides which other fields are used; a field the
kind does not use, or a required field the kind needs but lacks, is `400 validation_failed`):

| Wire field         | Type                       | Used by kind                | Rules                                              |
| ------------------ | -------------------------- | --------------------------- | -------------------------------------------------- |
| `kind`             | `FiscalYearLayoutKind`     | all (required)              |                                                    |
| `start_year`       | int?                       | `CALENDAR_MONTHS`           | `1900` to `2200`                                   |
| `start_month`      | int?                       | `CALENDAR_MONTHS`           | `1` to `12`                                        |
| `start_date`       | date?                      | `WEEK_PATTERN`, `UNDIVIDED` | `dd-MM-yyyy`                                       |
| `end_date`         | date?                      | `UNDIVIDED`                 | `dd-MM-yyyy`                                       |
| `pattern`          | `WeekPatternKind`?         | `WEEK_PATTERN`              |                                                    |
| `fifty_third_week` | bool?                      | `WEEK_PATTERN` (optional)   | default `false`: gives the last period a 53rd week |
| `periods`          | `ExplicitPeriodRequest[]`? | `EXPLICIT`                  | 1 to 53 entries                                    |

Kind to fields: `CALENDAR_MONTHS` needs `start_year`, `start_month`; `WEEK_PATTERN` needs `start_date`,
`pattern` (and may take `fifty_third_week`); `EXPLICIT` needs `periods`; `UNDIVIDED` needs `start_date`
and `end_date`.

**`ExplicitPeriodRequest`**: `start_date` (date, required), `end_date` (date, required), `name` (string?,
at most 100).

**`AddFiscalPeriodRequest`** (append a period to a year that is not fully divided): `name` (string,
required, at most 100), `start_date` (date, required), `end_date` (date, required).

**`FiscalPeriodCloseActRequest`** (close, close request): `reason` (string?, required by the service; at
most 500 code points, `accounting.fiscal_period_close_reason_too_long`), `close_before_period_end` (bool?,
default `false`; closes before the period's last day, which needs the override).

**`FiscalPeriodReasonRequest`** (reopen, lock, reject a close request): `reason` (string?, required by the
service).

### C.3 Response fields

**`FiscalYearResponse`**:

| Wire field   | Type                       | Notes                               |
| ------------ | -------------------------- | ----------------------------------- |
| `id`         | uuid                       |                                     |
| `code`       | string                     |                                     |
| `name`       | string                     |                                     |
| `start_date` | date                       |                                     |
| `end_date`   | date                       |                                     |
| `status`     | `FiscalYearStatusResponse` | derived on every read, never stored |

**`FiscalYearStatusResponse`**: `period_count` (int), `covered_days` (long), `year_days` (long),
`fully_divided` (bool), `closed` (bool), `locked` (bool), `periods_by_status` (object: each
`FiscalPeriodStatus` name to an int count, for example `{"OPEN": 3}`; keys are the enum names, not
snake-cased; every status is present, zero included, verified `FiscalYearStatus.byStatus`).

**`FiscalPeriodResponse`**: `id` (uuid), `fiscal_year_id` (uuid), `number` (int), `name` (string), `start_date`
(date), `end_date` (date), `status` (`FiscalPeriodStatus`).

**`FiscalPeriodCloseEvidenceResponse`**: `period_start` (date), `period_end` (date), `business_date` (date),
`debit_total` (decimal string), `credit_total` (decimal string), `accounts_moved` (int),
`period_end_overridden` (bool), `accounts_revalued` (int).

**`FiscalPeriodCloseRequestResponse`**: `id` (uuid), `fiscal_period_id` (uuid), `status`
(`FiscalPeriodCloseRequestStatus`), `close_before_period_end` (bool), `request_reason` (string), `requested_by`
(uuid), `requested_at` (datetime), `decided_by` (uuid?), `decided_at` (datetime?), `decision_reason`
(string?), `row_version` (long).

### C.4 Enums

| Enum                             | Values                                                     | Source                                             |
| -------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| `FiscalPeriodStatus`             | `FUTURE`, `OPEN`, `CLOSED`, `LOCKED`                       | `domain/FiscalPeriodStates.kt`                     |
| `FiscalPeriodCloseRequestStatus` | `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`             | `application/FiscalPeriodCloseRequestPorts.kt`     |
| `FiscalYearLayoutKind`           | `CALENDAR_MONTHS`, `WEEK_PATTERN`, `EXPLICIT`, `UNDIVIDED` | `adapter/inbound/web/dto/FiscalCalendarApiDtos.kt` |
| `WeekPatternKind`                | `FOUR_FOUR_FIVE`, `THIRTEEN_FOUR_WEEK`                     | `domain/FiscalCalendarPlanner.kt`                  |

Planner limits (`FiscalCalendarPlanner`): at most 53 periods a year (`MAX_PERIODS_PER_YEAR`), a period at
most 366 days (`MAX_PERIOD_DAYS`), a year at most 371 days (`MAX_YEAR_DAYS`), a name at most 100 characters
(`MAX_PERIOD_NAME_LENGTH`).

### C.5 Readiness codes (close, approve a close request)

Raised by `FiscalPeriodCloseReadinessPolicy` and `FxRevaluationCloseCheck`, all `409` unless stated:

| `code`                                              | Meaning                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| `accounting.fiscal_period_not_ended`                | the close date has not passed the period's last day (unless overridden)  |
| `accounting.fiscal_period_previous_not_closed`      | an earlier period is not closed                                          |
| `accounting.fiscal_period_pending_manual_journals`  | a manual journal in the period is still in `PENDING_APPROVAL` or a draft |
| `accounting.fiscal_period_reconciliation_break`     | a control-account reconciliation in the period has an open break         |
| `accounting.fiscal_period_trial_balance_unbalanced` | the trial balance of the period does not balance                         |
| `accounting.business_date_unavailable`              | the tenant business date cannot be read                                  |
| `accounting.fx_revaluation_not_current`             | the period's FX revaluation is missing or out of date                    |
| `accounting.fx_revaluation_closing_rate_missing`    | the closing rate for the period is missing                               |

### C.6 Period and close-request codes (state changes)

| `code`                                               | HTTP | Source                                                                                                                |
| ---------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| `accounting.fiscal_period_not_found`                 | 404  | `FiscalCalendarService`, `FiscalCalendarQueryService`, `FiscalPeriodLifecycleService`, `FiscalPeriodStateChangeGuard` |
| `accounting.fiscal_period_already_in_state`          | 409  | `FiscalPeriodStateChangeGuard`                                                                                        |
| `accounting.fiscal_period_state_change_failed`       | 409  | `FiscalPeriodStateChangeGuard` (defensive; a state change matched no row)                                             |
| `accounting.fiscal_period_locked`                    | 409  | `FiscalPeriodStateChangeGuard`, `FiscalPeriodLifecycleService`, `FiscalPeriodCloseRequestService`                     |
| `accounting.fiscal_period_transition_not_allowed`    | 409  | `FiscalPeriodLifecycleService`, `FiscalPeriodCloseRequestService`                                                     |
| `accounting.fiscal_period_reason_required`           | 422  | `FiscalPeriodLifecycleService`, `FiscalPeriodCloseRequestService`                                                     |
| `accounting.fiscal_period_close_reason_too_long`     | 422  | `FiscalPeriodCloseRequestService`                                                                                     |
| `accounting.fiscal_period_self_approval`             | 403  | `FiscalPeriodLifecycleService` (reopen and lock: the closer may not)                                                  |
| `accounting.fiscal_period_close_requires_approval`   | 409  | `FiscalPeriodLifecycleService` (direct close with the switch on)                                                      |
| `accounting.fiscal_period_close_request_pending`     | 409  | `FiscalPeriodCloseRequestService` (one pending per period)                                                            |
| `accounting.fiscal_period_close_request_not_found`   | 404  | `FiscalPeriodCloseRequestService`                                                                                     |
| `accounting.fiscal_period_close_request_not_pending` | 409  | `FiscalPeriodCloseRequestService`                                                                                     |
| `accounting.fiscal_period_close_self_approval`       | 403  | `FiscalPeriodCloseRequestService` (the requester approves or rejects)                                                 |
| `accounting.fiscal_period_close_not_the_requester`   | 403  | `FiscalPeriodCloseRequestService` (only the requester withdraws)                                                      |
| `accounting.fiscal_period_lock_timeout`              | 409  | `FiscalPeriodCloseRequestService` (the period's lock was not acquired in time)                                        |
| `accounting.fiscal_year_code_taken`                  | 409  | `FiscalCalendarService`                                                                                               |
| `accounting.fiscal_year_overlaps`                    | 409  | `FiscalCalendarService`                                                                                               |
| `accounting.fiscal_calendar_conflict`                | 409  | `FiscalCalendarService`                                                                                               |
| `accounting.fiscal_year_identity_invalid`            | 422  | `FiscalCalendarService`                                                                                               |
| `accounting.fiscal_calendar_bounds_invalid`          | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_calendar_period_count_invalid`    | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_period_not_contiguous`            | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_period_too_long`                  | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_year_too_long`                    | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_period_name_invalid`              | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_period_outside_year`              | 422  | `FiscalCalendarPlanner`                                                                                               |
| `accounting.fiscal_calendar_page_invalid`            | 422  | `FiscalCalendarQueryService`                                                                                          |

Ownership guards for period actions (summary): reopen and lock refuse the person who last closed the
period (`fiscal_period_self_approval`, 403); a close-request approval refuses the requester
(`fiscal_period_close_self_approval`, 403); reject refuses the requester (same code); withdraw
allows only the requester (`fiscal_period_close_not_the_requester`, 403). The frontend shows these
disabled with the reason where it can know them (the design's "Settled" section), otherwise names
the refusal.

---

## D. Manual journals (`ManualJournalController`, `/api/v1/accounting/manual-journals`)

### D.1 Routes

| Method  | Path                                    | Permission                | Idempotent | Request body                                                                                                      | Success                                                                                                                                    | Problem codes (status)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------- | --------------------------------------- | ------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/manual-journals`                      | `journal.view`            | no         | none. Query: `cursor` (uuid), `size`, `status` (`ManualJournalStatus`), `from`, `to` (`dd-MM-yyyy`, either alone) | `200` `ApiKeysetPage<ManualJournalSummaryResponse>`, newest first                                                                          | `400 invalid_parameter` (cursor, status, date, size); `422 accounting.report_range_invalid` (`to` before `from`); `403 forbidden`                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET`   | `/manual-journals/{id}`                 | `journal.view`            | no         | none                                                                                                              | `200` `ManualJournalResponse` (with lines)                                                                                                 | `404 accounting.manual_journal_not_found`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `GET`   | `/manual-journals/{id}/revisions`       | `journal.view`            | no         | none. Query: `page` (default 0), `size`                                                                           | `200` `ApiPage<ManualJournalRevisionResponse>`, oldest first; empty for a draft never amended                                              | `404 accounting.manual_journal_not_found`; `422 accounting.history_page_invalid` (page or size out of range); `400 invalid_parameter` (non-integer)                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET`   | `/manual-journals/{id}/preview`         | `journal.view`            | no         | none                                                                                                              | `200` `ManualJournalPreviewResponse` for a draft or one waiting for approval; `409` `…manual_journal_transition_not_allowed` for any other |
| `POST`  | `/manual-journals`                      | `journal.create_manual`   | yes        | `CreateManualJournalRequest`                                                                                      | `201` `ManualJournalResponse` (`DRAFT`)                                                                                                    | `400 validation_failed`; `422 accounting.manual_journal_reason_required` (a blank `title` or `narrative`); `422` the line codes in D.6; `422 accounting.branch_not_in_organisation`; `409 accounting.functional_currency_unavailable`                                                                                                                                                                                                                                                                                                                    |
| `PATCH` | `/manual-journals/{id}`                 | `journal.create_manual`   | yes        | `AmendManualJournalRequest` (`row_version` required)                                                              | `200` `ManualJournalResponse`                                                                                                              | `404 accounting.manual_journal_not_found`; `409 accounting.manual_journal_not_editable`; `409 accounting.manual_journal_stale`; `403 accounting.manual_journal_not_the_maker`; `422` D.6 (incl. `manual_journal_reason_required` for a blank `title`/`narrative`)                                                                                                                                                                                                                                                                                        |
| `POST`  | `/manual-journals/{id}/submit`          | `journal.submit`          | yes        | optional `ManualJournalTransitionRequest`                                                                         | `200` `ManualJournalResponse` (`PENDING_APPROVAL`)                                                                                         | `403 accounting.manual_journal_not_the_maker`; `409 accounting.manual_journal_transition_not_allowed`; `409 accounting.manual_journal_stale`; `422 accounting.reason_too_long`; `422` D.6 and the conversion codes of E.4 (submission checks every line complete, e.g. `exchange_rate_required`)                                                                                                                                                                                                                                                         |
| `POST`  | `/manual-journals/{id}/approve`         | `journal.approve`         | yes        | optional `ManualJournalTransitionRequest`                                                                         | `200` `ManualJournalApprovalResponse` (`POSTED`; carries the posted journal id and entry number)                                           | `403 accounting.manual_journal_self_approval` (the maker or the latest submitter); `403 accounting.manual_journal_branch_mismatch` (a journal naming a branch, approved from a session not selected on that branch, tenant-wide included); `403 accounting.system_actor_refused`; `403 forbidden` (a posting date before the business date without `journal.post_prior_period`); `422 accounting.reason_too_long`; `409 accounting.manual_journal_transition_not_allowed`; `409 accounting.manual_journal_stale`; the posting codes in E.4 (`409`/`422`) |
| `POST`  | `/manual-journals/{id}/reject`          | `journal.approve`         | yes        | `ManualJournalTransitionRequest` with `reason` (required)                                                         | `200` `ManualJournalResponse` (back to `DRAFT`)                                                                                            | `422 accounting.manual_journal_reason_required`; `422 accounting.reason_too_long`; `409 accounting.manual_journal_transition_not_allowed`; `409 accounting.manual_journal_stale`; `404`                                                                                                                                                                                                                                                                                                                                                                  |
| `POST`  | `/manual-journals/{id}/cancel`          | `journal.create_manual`   | yes        | optional `ManualJournalTransitionRequest`                                                                         | `200` `ManualJournalResponse` (`CANCELLED`, terminal)                                                                                      | `403 accounting.manual_journal_not_the_maker`; `422 accounting.reason_too_long`; `409 accounting.manual_journal_transition_not_allowed`; `404`                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST`  | `/manual-journals/{id}/cancel-stranded` | `accounting_draft.cancel` | yes        | `ManualJournalTransitionRequest` with `reason` (required)                                                         | `200` `ManualJournalResponse` (`CANCELLED`)                                                                                                | `403 forbidden` (break-glass `accounting_draft.cancel` re-checked by the service); `422 accounting.draft_cancel_reason_required`; `422 accounting.draft_cancel_reason_too_long`; `403 accounting.system_actor_refused`; `409 accounting.manual_journal_transition_not_allowed`; `404`                                                                                                                                                                                                                                                                    |

**`ManualJournalPreviewResponse`**: `functional_currency_code`, `lines`, `total_debit_functional?`,
`total_credit_functional?` and `problems` (`{code, detail}`, at most two: where it would post, and the first thing wrong
with its lines). A line is `ManualJournalLineResponse` with `market_functional_amount?` (a settlement line's value at its
rate, its `functional_amount` being the carried value) and `added_on_posting` (the realised gain or loss nobody entered).
With a problem in the lines, they are the lines as entered and the totals are null.

Notes:

- `GET /manual-journals` carries the coarse gate `journal.view` (`@PreAuthorize`); the `from`/`to`
  filter excludes a draft with no posting date.
- `approve` posts through the posting engine (section E.4): the journal is then immutable. The
  controller's own text: "Approve from a session selected on the journal's branch (selecting a branch
  needs a branch assignment); another session is `403 manual_journal_branch_mismatch`." The source code
  is `accounting.manual_journal_branch_mismatch` (`ManualJournalService`).
- Approve is idempotent: "Replaying the key returns the same response and posts once."
- Amend is by the maker only, and `row_version` must be the draft's current one, or the amendment is
  refused `409 accounting.manual_journal_stale`.

### D.2 Lifecycle (`ManualJournalStatus`)

`DRAFT` → `submit` → `PENDING_APPROVAL` → `approve` → `POSTED` (with `journal_entry_id`); `PENDING_APPROVAL`
→ `reject` (reason) → `DRAFT`; `DRAFT` → `cancel` (maker only, reason optional) or `cancel-stranded`
(break-glass, reason **always** required, verified `requireStrandedDraftCancellation`) → `CANCELLED`
(terminal). A `PENDING_APPROVAL` journal is not cancelled directly; it is first rejected to `DRAFT`. Amend is allowed in `DRAFT` only (`manual_journal_not_editable` otherwise).

### D.3 Request bodies

**`CreateManualJournalRequest`**:

| Wire field           | Type                         | Required | Rules                                                                             |
| -------------------- | ---------------------------- | -------- | --------------------------------------------------------------------------------- |
| `title`              | string                       | yes      | at most 200 (`chk_manual_journal_title`); a blank title is refused by the service |
| `narrative`          | string                       | yes      | at most 500; a blank narrative is refused by the service                          |
| `external_reference` | string?                      | no       | at most 100 (a document number)                                                   |
| `branch_id`          | uuid?                        | no       | absent: the caller's selected branch when there is one; otherwise tenant-level    |
| `transaction_date`   | date?                        | no       | `dd-MM-yyyy`                                                                      |
| `value_date`         | date?                        | no       | `dd-MM-yyyy`                                                                      |
| `posting_date`       | date?                        | no       | `dd-MM-yyyy`                                                                      |
| `lines`              | `ManualJournalLineRequest[]` | yes      | 1 to 200; `null` entries are refused; lines are numbered by position from 1       |

**`ManualJournalLineRequest`**:

| Wire field                 | Type            | Required | Rules                                                                                                                                                      |
| -------------------------- | --------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `side`                     | `PostingSide`   | yes      | `DEBIT` or `CREDIT`                                                                                                                                        |
| `account_id`               | uuid            | yes      | a postable, active account (`accounting.account_not_postable` otherwise)                                                                                   |
| `amount`                   | decimal string  | yes      | pattern `^-?\d{1,17}(\.\d{1,6})?$` (`NUMERIC(23, 6)`); the sign and positivity are the service's (`accounting.amount_not_positive`)                        |
| `currency_code`            | string          | yes      | `^[A-Z]{3}$`                                                                                                                                               |
| `narrative`                | string?         | no       | at most 500                                                                                                                                                |
| `functional_per_unit_rate` | decimal string? | no       | pattern `^(?=.*[1-9])0*\d{1,10}(\.\d{1,10}0*)?$` (positive, at most 10 integer and 10 fractional digits); functional units per one unit of `currency_code` |
| `functional_amount`        | decimal string? | no       | pattern `^(?=.*[1-9])\d{1,17}(\.\d{1,6})?$` (positive, `NUMERIC(23, 6)`); the line's amount in the functional currency                                     |

Rate and functional amount: both or neither. A line in the functional currency may omit both (stored at
rate `1`). A foreign line may omit both while a draft; submission refuses one that does
(`accounting.exchange_rate_required`). One without the other is `accounting.exchange_rate_required`; a
pair that disagrees with `amount` is `accounting.functional_amount_mismatch`.

**`AmendManualJournalRequest`** (`PATCH`): `row_version` (long, **required**, at least 0; the draft's row
version as the maker read it). Every other field is optional; absent is unchanged. An explicit `null` is
refused by the JSON layer for `title`, `narrative` and `lines` (and for a `null` entry inside `lines`):
`@JsonSetter(nulls = Nulls.FAIL)` makes Jackson raise an input mismatch, which the handler answers
`400 invalid_json` (source-verified mapping; not run). An explicit `null` clears `external_reference`,
`branch_id` (tenant-level), `transaction_date`, `value_date` and `posting_date`. `lines`, when given,
replaces the whole line set (1 to 200). A body with nothing but `row_version` is `400 validation_failed`
("At least one field is required.") (verified: `ManualJournalController.update` checks
`request.isEmpty()` and throws `InvalidRequestException("validation_failed", …)`). A missing
`row_version` is `400 validation_failed` (`@NotNull`). A blank `title`/`narrative` (on create or amend)
is `422 accounting.manual_journal_reason_required` ("A manual journal needs a title and a reason.").

**`ManualJournalTransitionRequest`**: `reason` (string?, unbounded on the wire; the service requires it
for reject and cancel-stranded, and caps it at 500 code points).

### D.4 Response fields

**`ManualJournalSummaryResponse`** (list items): `id` (uuid), `status` (`ManualJournalStatus`), `title`
(string), `narrative` (string), `external_reference` (string?), `branch_id` (uuid?), `transaction_date`,
`value_date`, `posting_date` (date?), `status_reason` (string?), `journal_entry_id` (uuid?, set once
`POSTED`), `row_version` (long).

**`ManualJournalResponse`**: the summary fields plus `lines` (`ManualJournalLineResponse[]`).

**`ManualJournalLineResponse`**: `line_number` (int), `account_id` (uuid), `side` (`PostingSide`), `amount`
(decimal string), `currency_code` (string), `narrative` (string?), `functional_per_unit_rate` (decimal string?,
`"1"` on a functional-currency line, `null` on a draft foreign line with no conversion yet),
`functional_amount` (decimal string?, equal to `amount` on a functional-currency line, `null` on a draft
foreign line with no conversion).

**`ManualJournalApprovalResponse`**: `manual_journal` (`ManualJournalResponse`), `journal_entry_id` (uuid),
`entry_number` (decimal string, gapless), `business_date` (date), `line_count` (int).

**`ManualJournalRevisionResponse`**: `revision_number` (int), `replaced_row_version` (long), `title`,
`narrative`, `external_reference`, `branch_id`, `transaction_date`, `value_date`, `posting_date`,
`lines` (`ManualJournalLineResponse[]`), `amended_by` (uuid), `amended_at` (datetime).

### D.5 Enums

| Enum                  | Values                                             | Source                         |
| --------------------- | -------------------------------------------------- | ------------------------------ |
| `ManualJournalStatus` | `DRAFT`, `PENDING_APPROVAL`, `POSTED`, `CANCELLED` | `domain/ManualJournalModel.kt` |
| `PostingSide`         | `DEBIT`, `CREDIT`                                  | `domain/AccountingDomain.kt`   |

Limits: title 200, narrative 500, external reference 100, 200 lines (`ManualJournalPolicy.MAXIMUM_LINES`).

### D.6 Problem codes

From `ManualJournalService`, `ManualJournalPolicy`, `ManualJournalDraftPatchService`,
`ManualJournalQueryService`, and the posting codes a manual approval can raise (section E.4):

| `code`                                                 | HTTP | Source                                                                                                                                              |
| ------------------------------------------------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting.manual_journal_not_found`                  | 404  | `ManualJournalService`, `ManualJournalDraftPatchService`                                                                                            |
| `accounting.manual_journal_not_editable`               | 409  | `ManualJournalService` (amend outside `DRAFT`)                                                                                                      |
| `accounting.manual_journal_stale`                      | 409  | `ManualJournalService`, `ManualJournalPolicy` (`row_version` moved)                                                                                 |
| `accounting.manual_journal_transition_not_allowed`     | 409  | `ManualJournalService`                                                                                                                              |
| `accounting.manual_journal_not_the_maker`              | 403  | `ManualJournalService`                                                                                                                              |
| `accounting.manual_journal_self_approval`              | 403  | `ManualJournalService` (maker or latest submitter approves)                                                                                         |
| `accounting.manual_journal_branch_mismatch`            | 403  | `ManualJournalService` (approve only: a journal naming a branch, from a session not selected on it)                                                 |
| `accounting.manual_journal_reason_required`            | 422  | `ManualJournalPolicy` (reject without a reason; a blank title or narrative on create or amend; cancel-stranded uses `draft_cancel_reason_required`) |
| `accounting.manual_journal_lines_invalid`              | 422  | `ManualJournalPolicy` (line count, shape, or positivity)                                                                                            |
| `accounting.manual_journal_external_reference_invalid` | 422  | `ManualJournalPolicy`                                                                                                                               |
| `accounting.unbalanced_posting`                        | 422  | `ManualJournalPolicy` (debits must equal credits)                                                                                                   |
| `accounting.account_not_postable`                      | 422  | `ManualJournalService` (a header, inactive, or non-manual account)                                                                                  |
| `accounting.branch_not_in_organisation`                | 422  | `ManualJournalService`                                                                                                                              |
| `accounting.functional_currency_unavailable`           | 409  | `ManualJournalService` (functional currency not set)                                                                                                |
| `accounting.report_range_invalid`                      | 422  | `ManualJournalQueryService` (`to` before `from`)                                                                                                    |
| `invalid_parameter`                                    | 400  | `ManualJournalQueryService` (cursor, status, dates, page size)                                                                                      |
| `accounting.history_page_invalid`                      | 422  | `HistoryPage` (revisions: page or size out of range)                                                                                                |
| `accounting.reason_too_long`                           | 422  | `AccountingControls` (submit, approve, reject, cancel: over 500 code points)                                                                        |

---

## E. Posted journals (`JournalController`, `/api/v1/accounting/journals`)

### E.1 Routes

| Method | Path                                 | Permission                                                    | Idempotent | Request body                                                                                               | Success                                                                                     | Problem codes (status)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | ------------------------------------ | ------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/journals`                          | none at the route; `journal.view` in the service              | no         | none. Query: `from`, `to` (both required, `dd-MM-yyyy`), `branch_id`, `fiscal_period_id`, `cursor`, `size` | `200` `ApiKeysetPage<JournalSummaryResponse>`, newest first                                 | `400 missing_parameter` (`from` or `to` absent); `400 invalid_parameter` (date, cursor, size); `429 rate_limit_exceeded` (policy `accounting-report`); `422 accounting.report_range_invalid` (`to` before `from`); `422 accounting.report_range_too_wide` (over 366 days); `422 accounting.branch_not_in_organisation`; `403 forbidden` (Missing permission: journal.view)                                                                                                                                                 |
| `GET`  | `/journals/{id}`                     | none at the route; service                                    | no         | none                                                                                                       | `200` `JournalResponse` (with lines)                                                        | `404 accounting.journal_not_found` (for a tenant-wide reader); `403 forbidden` for a branch-scoped reader on a miss                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET`  | `/journals/by-number/{entry_number}` | none at the route; service                                    | no         | none. `entry_number` is a long                                                                             | `200` `JournalResponse`                                                                     | `404 accounting.journal_not_found`; `403 forbidden` (branch-scoped miss)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET`  | `/journals/{id}/lineage`             | none at the route; service                                    | no         | none                                                                                                       | `200` `JournalLineageResponse`                                                              | `404 accounting.journal_not_found`; `403 forbidden` (branch-scoped miss)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST` | `/journals/{id}/reversal`            | `journal.reverse` at the route and tenant-wide in the service | yes        | optional `ReverseJournalRequest` (reason required)                                                         | `201` `JournalReversalResponse`; `200` when the reversal already existed (`replayed: true`) | `422 accounting.reversal_reason_required`; `422 accounting.reversal_reason_too_long`; `422 accounting.reversal_date_before_original`; `422 accounting.reversal_not_reversible`; `409 accounting.journal_already_reversed`; `403 accounting.journal_self_reversal`; `403 accounting.reversal_branch_mismatch`; `403 accounting.context_mismatch`; `403 forbidden` (a `posting_date` before the business date without `journal.post_prior_period`); `404 accounting.journal_not_found`; `409`/`422` the posting codes in E.4 |

Notes:

- The reads are **branch-aware** (ADR 0051 decision 9): they carry no `@PreAuthorize`. Without
  `branch_id`, the search needs `journal.view` tenant-wide; with `branch_id` it needs `journal.view` at
  that branch, asked **before** the branch is looked up (`JournalQueryService.authorise`). A tenant-wide
  reader who names a branch the tenant does not have gets `accounting.branch_not_in_organisation`.
- For a single journal, a tenant-wide reader gets the true `404`; a branch-scoped reader who cannot see
  it gets `403 Missing permission: journal.view.` instead, so the existence of a journal outside the
  reader's branches is not revealed (`JournalAccess`, `refuseIfScoped`).
- `page size` out of bounds on the search: `400 invalid_parameter` ("The page size must be between 1 and
  100.").
- The reversal's `201`/`200` split is the idempotent replay: `replayed` is `true` and nothing is written
  on a replay of an existing reversal.
- A reversal dated before the business date needs `journal.post_prior_period` (the `ReverseJournalRequest`
  description; the check is in the service, not a route gate).

### E.2 Request body

**`ReverseJournalRequest`**: `reason` (string, required by the service; at most 500 code points,
`accounting.reversal_reason_too_long` above that); `posting_date` (date?, `dd-MM-yyyy`; absent: the tenant's
business date; never before the journal's own date; a date before the business date needs
`journal.post_prior_period`).

### E.3 Response fields

**`JournalSummaryResponse`**: `id` (uuid), `entry_number` (decimal string, gapless), `entry_type`
(`JournalEntryType`), `branch_id` (uuid?), `fiscal_period_id` (uuid), `posting_date` (date), `business_date`
(date), `currency_code` (string, the posting's settlement currency), `functional_currency_code` (string),
`total_functional_amount` (decimal string: what the debit lines sum to), `line_count` (int), `narrative`
(string?), `reverses_journal_entry_id` (uuid?), `posted_at` (datetime, UTC), `posted_by`, and for a manual entry
`prepared_by` and `submitted_by` (each `{id, display_name}`, null for the system and a person who isn't a member).

**`JournalResponse`**: as the summary, plus `reversed_by_journal_entry_id` (uuid?) and `lines`
(`JournalLineResponse[]`). The summary's `id`/`entry_number` naming is the same for `JournalResponse`.

**`JournalLineResponse`**: `line_number` (int), `account_id` (uuid), `side` (`PostingSide`), `amount` (decimal
string, the line's account-currency amount), `currency_code` (string), `functional_amount` (decimal string),
`functional_currency_code` (string), `functional_per_unit_rate` (decimal string: functional units per one
unit of `currency_code`; `1` on a functional-currency line), `narrative` (string?), `subledger_reference`
(string?), `source_module` (string).

**`JournalReversalResponse`**: `reversal` (`JournalResponse`), `reversed_journal_entry_id` (uuid),
`replayed` (bool).

**`JournalLineageResponse`**: `posting_request` (`PostingRequestResponse`), `journal` (`JournalResponse`?),
`reversed_by_journal_entry_id` (uuid?), `corrected_by_posting_request_id` (uuid?).

**`PostingRequestResponse`** (allow-listed; the request fingerprint and correlation ids are never exposed):
`id` (uuid), `source_module` (string), `source_entity_type` (string), `source_entity_id` (uuid),
`source_reference` (string), `event_code` (string), `status` (`PostingRequestStatus`), `posting_rule_version_id`
(uuid?), `corrects_posting_request_id` (uuid?), `posting_date` (date), `business_date` (date), `posted_at`
(datetime?).

### E.4 Enums and the posting codes

| Enum                   | Values                                          | Source                       |
| ---------------------- | ----------------------------------------------- | ---------------------------- |
| `JournalEntryType`     | `STANDARD`, `MANUAL`, `REVERSAL`, `REVALUATION` | `domain/LedgerModel.kt`      |
| `PostingRequestStatus` | `PENDING`, `POSTED`                             | `domain/LedgerModel.kt`      |
| `PostingSide`          | `DEBIT`, `CREDIT`                               | `domain/AccountingDomain.kt` |

The codes a posting (a manual approval, a reversal) can raise, from `PostingEngine`, `PostingLegsPolicy`,
`PostingDatePolicy`, `PostingPeriodResolver`, `LegConversionPolicy`, `MoneyPolicy`, `DeclaredRatePolicy`,
`PostingTransactionBoundary`, and `JournalReversalService`. The HTTP status of each row is the status of
the exception its throw site raises (section A.6). The **meaning** column is a paraphrase of the constant's
name and its throw site; the exact rule is in the named policy and was not re-read line by line.

| `code`                                          | HTTP | Meaning                                                                                                                                                 |
| ----------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting.unbalanced_posting`                 | 422  | debits do not equal credits                                                                                                                             |
| `accounting.journal_total_too_large`            | 422  | a journal's total exceeds the representable bound                                                                                                       |
| `accounting.posting_date_in_future`             | 422  | the posting date is after the business date                                                                                                             |
| `accounting.transaction_date_in_future`         | 422  | the transaction date is in the future                                                                                                                   |
| `accounting.business_date_not_open`             | 409  | the business date's fiscal period is not open for posting                                                                                               |
| `accounting.business_date_unavailable`          | 409  | the business date cannot be read                                                                                                                        |
| `accounting.fiscal_period_not_found`            | 409  | the posting date falls in no fiscal period (**409 on posting**, not 404)                                                                                |
| `accounting.fiscal_period_not_yet_open`         | 409  | the period is still `FUTURE`                                                                                                                            |
| `accounting.fiscal_period_closed`               | 409  | the period is `CLOSED`                                                                                                                                  |
| `accounting.fiscal_period_locked`               | 409  | the period is `LOCKED`                                                                                                                                  |
| `accounting.organisation_not_postable`          | 409  | the organisation cannot take postings                                                                                                                   |
| `accounting.branch_not_postable`                | 409  | the branch cannot take postings                                                                                                                         |
| `accounting.context_mismatch`                   | 403  | the request's context does not match the journal                                                                                                        |
| `accounting.account_not_postable`               | 422  | a line names a header, inactive or non-postable account                                                                                                 |
| `accounting.control_account_reference_required` | 422  | a control account line lacks its sub-ledger reference                                                                                                   |
| `accounting.leg_currency_not_account_currency`  | 422  | a line's currency is not its account's currency                                                                                                         |
| `accounting.exchange_rate_required`             | 422  | a foreign line has no rate or functional amount                                                                                                         |
| `accounting.exchange_rate_invalid`              | 422  | a rate is not positive or not representable                                                                                                             |
| `accounting.exchange_rate_outside_tolerance`    | 422  | a declared rate is outside the tolerance band                                                                                                           |
| `accounting.exchange_rate_reference_missing`    | 422  | the rate has no reference rate to check against                                                                                                         |
| `accounting.functional_amount_mismatch`         | 422  | the functional amount disagrees with amount times rate                                                                                                  |
| `accounting.functional_amount_rounds_to_zero`   | 422  | the functional amount rounds to zero                                                                                                                    |
| `accounting.fx_rounding_line_invalid`           | 422  | a rounding line is malformed                                                                                                                            |
| `accounting.amount_not_positive`                | 422  | an amount is zero or negative                                                                                                                           |
| `accounting.amount_precision_exceeded`          | 422  | an amount has more fractional digits than the currency allows                                                                                           |
| `accounting.amount_too_large`                   | 422  | an amount exceeds `NUMERIC(23, 6)`                                                                                                                      |
| `accounting.currency_invalid`                   | 422  | a currency code is not a supported ISO code                                                                                                             |
| `accounting.functional_currency_unavailable`    | 409  | the functional currency is not set                                                                                                                      |
| `accounting.functional_currency_changed`        | 409  | the functional currency changed during the posting                                                                                                      |
| `accounting.functional_currency_lock_timeout`   | 409  | the functional-currency lock was not acquired in time                                                                                                   |
| `accounting.journal_sequence_missing`           | 409  | the gapless sequence row is missing                                                                                                                     |
| `accounting.posting_request_conflict`           | 409  | the same posting request was recorded with different content                                                                                            |
| `accounting.posting_retries_exhausted`          | 409  | the ledger was busy; retryable, the idempotency key is kept                                                                                             |
| `accounting.correction_target_not_found`        | 404  | a correction names no posting request                                                                                                                   |
| `accounting.correction_target_not_reversed`     | 409  | a correction targets a journal that was not reversed                                                                                                    |
| `accounting.correction_already_replaced`        | 409  | a correction targets a request already replaced                                                                                                         |
| `accounting.journal_not_found`                  | 404  | the journal is not in the tenant                                                                                                                        |
| `accounting.journal_already_reversed`           | 409  | the journal already has a reversal                                                                                                                      |
| `accounting.reversal_not_reversible`            | 422  | the journal is not a reversible kind                                                                                                                    |
| `accounting.reversal_date_before_original`      | 422  | the reversal date is before the journal's date                                                                                                          |
| `accounting.reversal_reason_required`           | 422  | no reason given                                                                                                                                         |
| `accounting.reversal_reason_too_long`           | 422  | reason over 500 code points                                                                                                                             |
| `accounting.reversal_branch_mismatch`           | 403  | the reversal's branch is not the caller's visible branch                                                                                                |
| `accounting.journal_self_reversal`              | 403  | a person may not reverse a journal they posted (separation of duties)                                                                                   |
| `accounting.manual_journal_branch_mismatch`     | 403  | a manual approval from another branch's session                                                                                                         |
| `accounting.posting_rule_ambiguous`             | 409  | more than one rule matches a posting event (from the rule-backed path)                                                                                  |
| `accounting.posting_rule_not_found`             | 422  | no rule for the event (rule-backed posting)                                                                                                             |
| `forbidden`                                     | 403  | a backdated posting without `journal.post_prior_period` (`PostingPeriodResolver`, break-glass; detail "Missing permission: journal.post_prior_period.") |

Read-side codes on the journal routes: `accounting.journal_not_found` (404),
`accounting.branch_not_in_organisation` (422), `accounting.report_range_invalid` (422),
`accounting.report_range_too_wide` (422), `invalid_parameter` (400), `forbidden` (403).

### E.5 Slice 5 notes

- **Assumptions 1-5 verified** against the platform at `2e6453a` (`kevogaba/finaxis-platform`, read
  at that commit): 1, the four reads carry no view `@PreAuthorize`; a search without `branch_id` needs
  `journal.view` tenant-wide and with it `journal.view` at that branch, asked before the branch is
  looked up; 2, the search reads `size + 1` rows, so `next_cursor` is set only when another row exists,
  and the cursor is `<yyyy-MM-dd>.<uuid>`; 3, the by-number read takes a `Long` (out of range is
  `400 invalid_parameter`) with the visibility of 1; 4, the E.3 fields, with no poster or preparer
  anywhere (AG-18, closed since: see E.3's `posted_by`, `prepared_by` and `submitted_by`); 5, the reversal is tenant-wide, at the route (`hasAuthority('journal.reverse')`) and
  in the service (`requireTenantPermission`), in the order of E.1.
- **Reversal and branches.** A reversal of a branch-posted journal is refused (`403
accounting.reversal_branch_mismatch`) unless the session is on that branch: the session rule is the
  original's branch, while the permission stays tenant-wide.
- **Gaps recorded** in `docs/backend-accounting-gaps.md` (Slice 5 notes): AG-18 to AG-21, and the
  extensions of AG-4 and AG-15.

---

## F. Reports (`ReportController`, `TrialBalanceExportController`, `AccountBalanceController`)

### F.1 Routes

No route carries a `@PreAuthorize` view gate (`ReportController` class comment, ADR 0051 decision 9,
ADR 0030 point 5). The services decide from the caller's grants (`requireReportView`): a tenant-wide
read needs `accounting_report.view` tenant-wide; with `branch_id` it needs the view at that branch, asked
before the branch is looked up. A refusal is `403 forbidden` with detail "Missing permission:
accounting_report.view.". The export also needs `accounting_report.export`.

| Method | Path                               | Permission (service)                                    | Query                                                                                    | Success                                                        | Problem codes (status)                                                                                                                                                                                                                                                                                                                                                                                       |
| ------ | ---------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/reports/trial-balance`           | `accounting_report.view`                                | `fiscal_period_id` **or** (`from` and `to`, `dd-MM-yyyy`, at most 366 days); `branch_id` | `200` `TrialBalanceResponse`                                   | `422 accounting.report_scope_invalid` (both or neither of a period and a window); `422 accounting.report_range_invalid`; `422 accounting.report_range_too_wide`; `422 accounting.branch_not_in_organisation`; `404 accounting.fiscal_period_not_found`; `409 accounting.trial_balance_unbalanced`; `422 accounting.functional_currency_unavailable`; `400 invalid_parameter`                                 |
| `GET`  | `/reports/gl-accounts/{id}/ledger` | `accounting_report.view`                                | `from`, `to` (both required), `branch_id`, `cursor` (sealed), `size`                     | `200` `AccountLedgerPageResponse`                              | `404 accounting.gl_account_not_found`; `422 accounting.report_range_invalid`; `422 accounting.report_range_too_wide`; `422 accounting.branch_not_in_organisation`; `422 accounting.report_cursor_invalid`; `422 accounting.report_cursor_stale`; `422 accounting.report_page_size_invalid`; `422 accounting.functional_currency_unavailable`; `400 missing_parameter` (`from`/`to`); `400 invalid_parameter` |
| `GET`  | `/reports/account-rollup`          | `accounting_report.view`                                | `root_account_id`?, `fiscal_period_id` **or** (`from`,`to`), `branch_id`                 | `200` `AccountRollupResponse` `{items}`, code order, not paged | `404 accounting.fiscal_period_not_found`; `404 accounting.gl_account_not_found` (the root); `422` the scope and window codes above                                                                                                                                                                                                                                                                           |
| `GET`  | `/reports/balance-sheet`           | `accounting_report.view`                                | `as_of` (`dd-MM-yyyy`, required), `branch_id`                                            | `200` `BalanceSheetResponse`                                   | `409 accounting.balance_sheet_unbalanced`; `422 accounting.branch_not_in_organisation`; `422 accounting.functional_currency_unavailable`; `400 missing_parameter` (`as_of`); `400 invalid_parameter`                                                                                                                                                                                                         |
| `GET`  | `/reports/income-statement`        | `accounting_report.view`                                | `fiscal_period_id` **or** (`from`,`to`), `branch_id`                                     | `200` `IncomeStatementResponse`                                | `404 accounting.fiscal_period_not_found`; `422` the scope and window codes above                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/reports/trial-balance/export`    | `accounting_report.export` and `accounting_report.view` | as the trial balance                                                                     | `200` `text/csv; charset=UTF-8` (RFC 4180, CRLF, header row)   | `400 accounting.report_export_too_large` (more than `finaxis.accounting.report-export-max-rows` lines, default 10000); `429 rate_limit_exceeded` (policy `tenant-export`, 5 a minute by default); the trial-balance codes above                                                                                                                                                                              |
| `GET`  | `/gl-accounts/{id}/balance`        | `accounting_report.view`                                | `branch_id`                                                                              | `200` `AccountBalanceResponse`                                 | `404 accounting.gl_account_not_found`; `409 accounting.business_date_unavailable`; `422 accounting.branch_not_in_organisation`; `422 accounting.functional_currency_unavailable`                                                                                                                                                                                                                             |

Notes:

- The trial balance, income statement and account rollup take **either** `fiscal_period_id` **or**
  `from` and `to`, never both (`accounting.report_scope_invalid`, 422).
- `as_of` on the balance sheet and on the account balance is the date the figures are as of; the
  account balance's `as_of` is the tenant's **business date** (`AccountBalanceController` class
  comment, ADR 0053 decision 9). The `as_of` in the balance-sheet request is a query parameter, not
  the business date.
- The **balance sheet and trial balance are proven balanced or refused**: an unbalanced scope is
  `409`, never reported. The trial balance response's `balanced` is always `true`.
- Window rule (`ReportWindowPolicy`): a window ends on or after it starts (`accounting.report_range_invalid`)
  and covers at most **366 days**, inclusive of both ends (`accounting.report_range_too_wide`).
- The **ledger's page size** is refused `422 accounting.report_page_size_invalid` by
  `LedgerReportingService`. The controller's OpenAPI says `400` ("a page size out of range"). The
  source status is `422`; the runtime status is the service's.
- The **ledger is not an `ApiKeysetPage`**: its envelope is `AccountLedgerPageResponse` (section F.2),
  which carries `next_cursor` and no `page_size`. The brief's "keyset" classification of the ledger holds for
  the paging behaviour, not the envelope.
- Current earnings on the balance sheet is **profit since inception** (no year-end close exists yet, #370).
- The balance sheet takes no period or window, so it never raises `accounting.report_scope_invalid`
  (that code is the trial balance's, roll-up's and income statement's). The account balance reads the
  business date (`409 accounting.business_date_unavailable` when there is none); the ledger does not.
- The ledger lists movements **oldest first**. Every `/reports/**` GET is rate-limited by the
  `accounting-report` policy (60 a minute by default, `429 rate_limit_exceeded`), the export by
  `tenant-export`. The export's `Content-Disposition` is
  `attachment; filename="trial-balance-<from dd-MM-yyyy>-<to dd-MM-yyyy>.csv"`, with `Cache-Control: no-store`;
  with `branch_id` the export permission is checked at that branch, otherwise tenant-wide.
- The export takes `exclude_closing_journals`, as the trial balance does.
- Every report names its `functional_currency_code`. `IncomeStatementResponse` has `books_opened_on` (date?: the posted opening balances)
  and `covers_from` (date?: the first day of the window the books cover, `null` for none of it), the latter in its `comparative` too.

### F.2 Response fields

**`TrialBalanceResponse`**: `functional_currency_code` (string; the currency of the totals), `branch_id`
(uuid?), `fiscal_period_id` (uuid?), `from_date` (date), `to_date` (date), `lines`
(`TrialBalanceLineResponse[]`), `total_debit` (decimal string), `total_credit` (decimal string), `balanced` (bool, always `true`).

**`TrialBalanceLineResponse`**: `account_id` (uuid), `account_code` (string), `account_name` (string),
`account_class` (`AccountClass`), `opening_signed` (decimal, functional, signed: debit positive, credit
negative), `debit_movement` (decimal, functional), `credit_movement` (decimal, functional),
`closing_signed` (decimal, functional, signed), `closing_debit` (decimal, functional), `closing_credit`
(decimal, functional), `account_currency_code` (string), `account_currency_opening_signed`,
`account_currency_debit_movement`, `account_currency_credit_movement`, `account_currency_closing_signed`
(decimals in the account's own currency; the closing and opening are signed).

**`AccountLedgerPageResponse`**: `account_id` (uuid), `account_code`, `account_name`, `account_class` (strings), `branch_id` (uuid?), `from_date`, `to_date` (dates),
`functional_currency_code`, `account_currency_code` (strings), `opening_signed` (decimal, functional, signed),
`account_currency_opening_signed` (decimal), `movements` (`LedgerMovementResponse[]`), `closing_signed`
(decimal, functional, signed: the balance after this page's last line), `account_currency_closing_signed`
(decimal), `next_cursor` (string?; `null` on the last page; send back unchanged with the same filters).

**`LedgerMovementResponse`**: `line_id` (uuid), `journal_entry_id` (uuid), `entry_number` (decimal string),
`entry_type` (string; see `JournalEntryType`, section E.4), `posting_date` (date), `branch_id` (uuid?),
`debit` (decimal, functional), `credit` (decimal, functional), `narrative` (string?), `source_module` (string),
`subledger_reference` (string?), `running_balance_signed` (decimal, functional, signed),
`account_currency_debit` (decimal; `0` when a credit), `account_currency_credit` (decimal; `0` when a debit),
`account_currency_running_balance_signed` (decimal, signed).

**`AccountRollupResponse`**: `functional_currency_code`, `branch_id` (uuid?), `fiscal_period_id` (uuid?), `from_date`, `to_date` and `items`
(`AccountRollupNodeResponse[]`), in code order, not paged.

**`AccountRollupNodeResponse`**: `account_id`, `account_code`, `account_name`, `account_class`,
`parent_account_id` (uuid?), `depth` (int), `own_signed` (decimal, signed), `subtree_signed` (decimal, signed).

**`BalanceSheetResponse`**: `functional_currency_code` (string), `books_opened_on` (date?), `branch_id` (uuid?), `as_of_date` (date),
`assets` (`BalanceSheetSectionResponse`), `liabilities` (section), `equity` (section),
`current_earnings` (decimal string), `total_assets` (decimal string), `total_liabilities_and_equity` (decimal
string), `balanced` (bool).

**`BalanceSheetSectionResponse`**: `section` (`StatementSection`: `ASSETS`, `LIABILITIES`, `EQUITY`, `INCOME`,
`EXPENSES`), `lines` (`BalanceSheetLineResponse[]`), `total` (decimal string).

**`BalanceSheetLineResponse`**: `account_id`, `account_code`, `account_name`, `account_class`, `parent_account_id`
(uuid?), `depth` (int), `signed_amount` (decimal, signed), `amount` (decimal, **as the statement presents it**:
a liability, equity or income account reads positive when its balance is a credit), `account_currency_code`
(string), `account_currency_signed_amount` (decimal), `account_currency_amount` (decimal).

**`IncomeStatementResponse`**: `branch_id` (uuid?), `fiscal_period_id` (uuid?), `from_date`, `to_date` (dates),
`income` (`FinancialStatementSectionResponse`), `expenses` (section), `net_income` (decimal string).

**`FinancialStatementSectionResponse`**: `section` (`StatementSection`), `lines`
(`FinancialStatementLineResponse[]`), `total` (decimal string, functional).

**`FinancialStatementLineResponse`**: `account_id`, `account_code`, `account_name`, `account_class`,
`parent_account_id` (uuid?), `depth` (int), `signed_amount` (decimal, functional, signed), `amount`
(decimal, presented as the statement presents it).

**`AccountBalanceResponse`**: `account_id` (uuid), `branch_id` (uuid?), `as_of_date` (date; the business date),
`functional_currency_code` (string), `balance_signed` (decimal, functional, signed), `account_currency_code`
(string), `account_currency_balance_signed` (decimal, signed).

Money convention for every report: plain decimal strings, never rescaled; "signed" means debit positive,
credit negative; the statements' `amount` is the presented sign.

### F.3 Enums

| Enum               | Values                                                  | Source                                              |
| ------------------ | ------------------------------------------------------- | --------------------------------------------------- |
| `StatementSection` | `ASSETS`, `LIABILITIES`, `EQUITY`, `INCOME`, `EXPENSES` | `application/reporting/FinancialStatementModels.kt` |
| `AccountClass`     | `ASSET`, `LIABILITY`, `EQUITY`, `INCOME`, `EXPENSE`     | `domain/GlAccountModel.kt`                          |

### F.4 Report and export problem codes (beyond those in F.1)

| `code`                                       | HTTP | Source                                                                                                                                 |
| -------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting.report_scope_invalid`            | 422  | `LedgerReportingService`, `FinancialStatementService`                                                                                  |
| `accounting.report_range_invalid`            | 422  | `ReportWindowPolicy` (window reversed)                                                                                                 |
| `accounting.report_range_too_wide`           | 422  | `ReportWindowPolicy` (over 366 days)                                                                                                   |
| `accounting.report_page_size_invalid`        | 422  | `LedgerReportingService`                                                                                                               |
| `accounting.report_cursor_invalid`           | 422  | `LedgerPageCursors` (forged, expired, another caller's or another window's cursor; always this one message)                            |
| `accounting.report_cursor_stale`             | 422  | `LedgerReportingService` (the ledger changed since the page was read)                                                                  |
| `accounting.report_export_too_large`         | 400  | `TrialBalanceExportService`                                                                                                            |
| `accounting.trial_balance_unbalanced`        | 409  | `LedgerReportingService`                                                                                                               |
| `accounting.balance_sheet_unbalanced`        | 409  | `FinancialStatementService`                                                                                                            |
| `accounting.business_date_unavailable`       | 409  | `LedgerReportingService` (account balance only)                                                                                        |
| `accounting.functional_currency_unavailable` | 422  | `LedgerReportingService`, `FinancialStatementService` (trial balance, ledger, account balance, balance sheet; 422 here, 409 elsewhere) |
| `accounting.fiscal_period_not_found`         | 404  | `LedgerReportingService`, `FinancialStatementService`                                                                                  |
| `accounting.gl_account_not_found`            | 404  | `LedgerReportingService` (ledger, balance, roll-up root)                                                                               |
| `accounting.branch_not_in_organisation`      | 422  | `LedgerReportingService`, `FinancialStatementService`                                                                                  |
| `accounting.journal_not_found`               | 404  | `LedgerReportingService` (a journal named by a report)                                                                                 |
| `invalid_parameter`                          | 400  | malformed date, identifier, cursor shape or size                                                                                       |
| `forbidden`                                  | 403  | "Missing permission: accounting_report.view." / `.export`                                                                              |

The ledger's sealed cursor is caller-bound: it names the organisation, actor, account, branch and window,
and the cursor's lifetime is 30 minutes (section A.8).

### F.5 Slice 6 notes

- **Assumptions 1-8 verified** against the platform at `2e6453a` (`kevogaba/finaxis-platform`, read at that
  commit): 1, the five reads and the account balance carry no `@PreAuthorize`, and `requireReportView` is
  asked before a `branch_id` is looked up (a scoped reader gets the same `403` for an unknown branch); 2, the
  controller-level `400`s (strict `dd-MM-yyyy`, uuids, integer `size`, required ledger ends and `as_of`, an
  empty `cursor` read as absent); 3, the service order of each report (view, scope, branch, functional
  currency, then the balance or window checks); 4, scope is `fiscal_period_id` xor both dates, and the window
  rule is one copy for every report (inverted, or over 366 days inclusive); 5, every figure is derived from
  `journal_line`, reversals net out, the trial balance is in account-code order and `balanced` is always
  `true`, the roll-up's figures are the window's movements, not balances; 6, the ledger page is
  `AccountLedgerPageResponse` (no `page_size`), oldest first by `(posting_date, line id)`, with `next_cursor`
  set only when another row exists and the page's opening a sealed balance; 7, the sealed cursor is
  `v1.<payload>.<HMAC-SHA256>` under the purpose `finaxis.accounting.ledger-cursor.v2`, expires after 30
  minutes, is integrity-protected and not confidential, and is at most 4096 characters; 8, the account
  balance is as of the tenant's business date, never the caller's.
- **The `0` scale of defaulted zeros.** A sum of stored values is at scale 6 (`1000.000000`), but a figure
  with no contributing line is the plain `0` (scale 0). The UI renders both as `KES 0.00`, so the scale is
  not a signal.
- **`section` is a plain string** on the balance sheet and income statement sections (`z.string()`, an open
  string, as the other enum-like fields). The pages title their own sections, so the wire value is not shown.
- **The roll-up's figures are movements.** "Own movement" and "With sub-accounts" are the window's movements
  of the node and of its subtree, signed (debit positive); they are not closing balances, and the page says so
  in its column names.
- **The 4096 cap.** A `cursor` longer than 4096 characters is never sent (the page shows its malformed note);
  a shorter one the platform refuses for form, age, scope or staleness shows page one with the note for that
  refusal (R7).
- **Gaps recorded** in `docs/backend-accounting-gaps.md` (Slice 6 notes): AG-22 to AG-26, and the extension of
  AG-19 (a branch-scoped report reader reads one branch per request).

---

## G. Later-release areas (route, permission, cursor and field names; per-field rules NOT CAPTURED)

The design's later releases (posting rules, reconciliation, FX revaluation, exchange rates and
tolerances, daily-balance rebuilds) are captured here at the level the design needs: routes, permission
codes, paging, idempotency, enums, response field **names and Kotlin types**, and the problem codes the
services raise. Per-field validation rules and the full error matrix are **NOT CAPTURED** and must be
taken from the DTO and service sources before any of these areas is built.

### G.1 Reconciliation (`ControlAccountReconciliationController`, `ReconciliationRunController`)

| Method | Path                                         | Permission               | Idempotent | Paging                                         | Request                                                               | Success                                          |
| ------ | -------------------------------------------- | ------------------------ | ---------- | ---------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------ |
| `POST` | `/control-accounts/{id}/reconciliation-runs` | `reconciliation.run`     | yes        | none                                           | `RunReconciliationRequest`: `as_of_date` (date?), `branch_id` (uuid?) | `201` `ReconciliationRunResponse`                |
| `GET`  | `/control-accounts/{id}/reconciliation-runs` | `reconciliation.view`    | no         | keyset (`cursor` = last run uuid, `size`)      | none                                                                  | `200` `ApiKeysetPage<ReconciliationRunResponse>` |
| `POST` | `/reconciliation-runs/{id}/resolve`          | `reconciliation.resolve` | yes        | none                                           | optional `ResolveReconciliationRequest`: `reason` (string?)           | `200` `ReconciliationRunResponse`                |
| `GET`  | `/daily-balance-rebuilds`                    | `reconciliation.view`    | no         | offset (`account_id` required, `page`, `size`) | none                                                                  | `200` `ApiPage<DailyBalanceRebuildResponse>`     |

`ReconciliationRunResponse` fields: `id` (uuid), `account_id` (uuid), `branch_id` (uuid?), `subledger_kind`
(`ControlSubledgerKind`), `as_of_date` (date), `currency_code` (string), `status` (`ReconciliationStatus`:
`MATCHED`, `BREAK`, `RESOLVED`), `gl_balance` (string), `subledger_balance` (string), `difference` (string),
`tolerance` (string), `tolerance_source` (string?; `ToleranceSource` values `EXACT`, `CONFIGURED`),
`provider` (string), `position_count` (long?), `snapshot_id` (string?), `gl_checkpoint_date` (date?),
`gl_projection_watermark` (date?), `detail` (object, `Map<String, Any?>`: keys are not snake-cased,
value types depend on the sub-ledger provider and are NOT VERIFIED), `resolution_reason`
(string?), `resolved_by` (uuid?), `resolved_at` (datetime?), `run_by` (uuid?), `run_at` (datetime).

`DailyBalanceRebuildResponse`: `account_id` (uuid), `branch_id` (uuid?), `from_date`, `built_for_business_date`
(date), `reason` (string), `series_rebuilt` (int), `actor_id` (uuid), `rebuilt_at` (datetime).

Codes (from `ControlAccountReconciliationService`, `DailyBalanceProjectionService`, `JooqReconciliationAdapters`,
`SubledgerProofProviderRegistry`): `accounting.reconciliation_run_not_found` (404),
`accounting.gl_account_not_found` (404), `accounting.not_a_control_account` (422),
`accounting.currency_not_supported` (422), `accounting.branch_not_in_organisation` (422),
`accounting.reconciliation_date_in_future` (422), `accounting.subledger_balance_precision` (422),
`accounting.subledger_detail_invalid` (422), `accounting.reconciliation_reason_required` (422),
`accounting.reconciliation_not_a_break` (409), `accounting.reconciliation_self_resolution` (403),
`accounting.functional_currency_unavailable` (409), `accounting.business_date_unavailable` (409),
`accounting.snapshot_isolation_unavailable` (409), `accounting.subledger_provider_missing` (409),
`accounting.daily_balance_rebuild_reason_required` (422), `accounting.daily_balance_rebuild_reason_too_long`
(422), `accounting.projection_range_invalid` (409), `accounting.page_size_out_of_range` (422).

### G.2 Exchange rates and tolerances (`ExchangeRateController`, `ExchangeRateToleranceController`)

| Method | Path                                      | Permission                        | Idempotent | Paging                                                                                                                          | Request / success                                                                                                                                                                                                                                                                                                  |
| ------ | ----------------------------------------- | --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`  | `/exchange-rates`                         | `exchange_rate.view`              | no         | offset (`page`, `size`), filters `currency_code`, `rate_type`, `status`, `from`, `to` (`rate_date`, `dd-MM-yyyy`, either alone) | `200` `ApiPage<ExchangeRateResponse>`, newest proposal first                                                                                                                                                                                                                                                       |
| `GET`  | `/exchange-rates/{id}`                    | `exchange_rate.view`              | no         | none                                                                                                                            | `200` `ExchangeRateResponse`                                                                                                                                                                                                                                                                                       |
| `POST` | `/exchange-rates`                         | `exchange_rate.propose`           | yes        | none                                                                                                                            | `ProposeExchangeRatesRequest` `{rates: [{currency_code, rate_type, rate_date, rate}]}` (1 to 100 items, all required; `rate` a positive decimal string, at most 10 integer and 10 fractional digits; each `(currency_code, rate_type, rate_date)` once) → `201` `ExchangeRateBatchResponse` `{items}`, all or none |
| `POST` | `/exchange-rates/{id}/approve`            | `exchange_rate.approve`           | yes        | none                                                                                                                            | `200` `ExchangeRateResponse`                                                                                                                                                                                                                                                                                       |
| `POST` | `/exchange-rates/{id}/reject`             | `exchange_rate.approve`           | yes        | none                                                                                                                            | optional `ExchangeRateReasonRequest` `{reason}` (required by the service, at most 500) → `200` `ExchangeRateResponse`                                                                                                                                                                                              |
| `POST` | `/exchange-rates/{id}/withdraw`           | `exchange_rate.propose`           | yes        | none                                                                                                                            | `200` `ExchangeRateResponse`                                                                                                                                                                                                                                                                                       |
| `GET`  | `/exchange-rate-tolerances`               | `exchange_rate.view`              | no         | offset (`page`, `size`), `status` filter                                                                                        | `200` `ApiPage<ExchangeRateToleranceResponse>`                                                                                                                                                                                                                                                                     |
| `GET`  | `/exchange-rate-tolerances/{id}`          | `exchange_rate.view`              | no         | none                                                                                                                            | `200` `ExchangeRateToleranceResponse`                                                                                                                                                                                                                                                                              |
| `POST` | `/exchange-rate-tolerances`               | `exchange_rate_tolerance.propose` | yes        | none                                                                                                                            | `ProposeExchangeRateToleranceRequest` `{currency_code?, band_bps, max_rate_age_days?}` (`band_bps` int required, 0 to 10000; `max_rate_age_days` int, 0 to 31, absent → 0; `currency_code` absent/null = tenant default) → `201` `ExchangeRateToleranceResponse` (verified)                                        |
| `POST` | `/exchange-rate-tolerances/{id}/approve`  | `exchange_rate_tolerance.approve` | yes        | none                                                                                                                            | `200` `ExchangeRateToleranceResponse`                                                                                                                                                                                                                                                                              |
| `POST` | `/exchange-rate-tolerances/{id}/reject`   | `exchange_rate_tolerance.approve` | yes        | none                                                                                                                            | `ExchangeRateReasonRequest` → `200`                                                                                                                                                                                                                                                                                |
| `POST` | `/exchange-rate-tolerances/{id}/withdraw` | `exchange_rate_tolerance.propose` | yes        | none                                                                                                                            | `200` `ExchangeRateToleranceResponse`                                                                                                                                                                                                                                                                              |
| `POST` | `/exchange-rate-tolerances/{id}/retire`   | `exchange_rate_tolerance.approve` | yes        | none                                                                                                                            | `200` `ExchangeRateToleranceResponse`                                                                                                                                                                                                                                                                              |

`ExchangeRateResponse`: `id`, `currency_code`, `functional_currency_code` (string), `rate_type`
(`ExchangeRateType`: `DAILY`, `CLOSING`), `rate_date` (date), `rate` (string), `source` (string), `status`
(`ExchangeRateStatus`: `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `SUPERSEDED`), `proposed_by` (uuid),
`proposed_at` (datetime), `decided_by` (uuid?), `decided_at` (datetime?), `decision_reason` (string?),
`row_version` (long).

`ExchangeRateToleranceResponse`: `id`, `currency_code` (string?), `band_bps` (int), `max_rate_age_days` (int),
`status` (`ExchangeRateToleranceStatus`: `PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `RETIRED`),
`proposed_by`, `proposed_at`, `decided_by`, `decided_at`, `decision_reason`, `retired_by` (uuid?),
`retired_at` (datetime?), `row_version` (long).

Codes: `accounting.exchange_rate_not_found` (404), `accounting.exchange_rate_pending` (409),
`accounting.exchange_rate_not_pending` (409), `accounting.exchange_rate_self_approval` (403),
`accounting.exchange_rate_not_the_proposer` (403), `accounting.exchange_rate_batch_invalid` (422),
`accounting.exchange_rate_currency_functional` (422), `accounting.exchange_rate_reason_required` (422),
`accounting.exchange_rate_reason_too_long` (422), `accounting.report_range_invalid` (422),
`accounting.functional_currency_unavailable` (409), `accounting.exchange_rate_tolerance_not_found` (404),
`accounting.exchange_rate_tolerance_pending` (409), `accounting.exchange_rate_tolerance_not_pending` (409),
`accounting.exchange_rate_tolerance_not_approved` (409), `accounting.exchange_rate_tolerance_self_approval`
(403), `accounting.exchange_rate_tolerance_not_the_proposer` (403),
`accounting.exchange_rate_tolerance_retirer_is_approver` (403), `accounting.exchange_rate_tolerance_invalid`
(422), `accounting.exchange_rate_tolerance_reason_required` (422),
`accounting.exchange_rate_tolerance_reason_too_long` (422), `accounting.currency_invalid` (422, an unknown
currency in a proposed rate), `accounting.history_page_invalid` (422, either list's `page`/`size` out of
range), `invalid_parameter` (400, a malformed `currency_code`, `from`/`to`, `page`/`size`). Both lists are
newest proposal first (the controllers' operation descriptions). The rate list's filters are bound by
`@ModelAttribute`, so a malformed `rate_type`/`status` there is a binding error, whose problem code
(`validation_failed` or `invalid_parameter`) is NOT VERIFIED; on the tolerance list `status` is a plain
`@RequestParam` (`400 invalid_parameter`). Tolerance approve also refuses the person who approved the band
being replaced; retire refuses the person who approved the band (`retirer_is_approver`).

### G.3 FX revaluation (`FxRevaluationController`)

| Method | Path                       | Permission            | Idempotent | Paging                                       | Request / success                                                                        |
| ------ | -------------------------- | --------------------- | ---------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET`  | `/fx-revaluations/preview` | `fx_revaluation.view` | no         | none                                         | `fiscal_period_id` (uuid, required) → `200` `FxRevaluationPreviewResponse`; `404` period |
| `POST` | `/fx-revaluations`         | `fx_revaluation.run`  | yes        | none                                         | `RunFxRevaluationRequest` `{fiscal_period_id?}` → `201` `FxRevaluationRunDetailResponse` |
| `GET`  | `/fx-revaluations`         | `fx_revaluation.view` | no         | offset (`page`, `size`, `fiscal_period_id`?) | `200` `ApiPage<FxRevaluationRunResponse>`                                                |
| `GET`  | `/fx-revaluations/{id}`    | `fx_revaluation.view` | no         | offset (`page`, `size` for the lines)        | `200` `FxRevaluationRunDetailResponse`; `404` run                                        |

`FxRevaluationPreviewResponse`: `fiscal_period_id` (uuid), `revaluation_date` (date), `functional_currency_code`,
`applicable` (bool), `missing_rate_currencies` (string[]), `lines_considered` (int), `lines_adjusted` (int),
`lines` (`FxRevaluationLineResponse[]`).
`FxRevaluationRunResponse`: `id`, `fiscal_period_id`, `run_number` (int), `revaluation_date` (date),
`functional_currency_code`, `lines_considered`, `lines_adjusted`, `journals_posted` (int), `created_at`
(datetime), `created_by` (uuid).
`FxRevaluationRunDetailResponse`: `run` (`FxRevaluationRunResponse`), `lines` (`FxRevaluationLineResponse[]`),
`page` (int), `page_size` (int), `total_lines` (long).
`FxRevaluationLineResponse`: `account_id`, `account_code` (string?), `branch_id` (uuid?), `currency_code`,
`foreign_balance`, `functional_balance` (strings), `closing_rate`, `target_functional`, `adjustment_functional`
(strings?), `journal_entry_id` (uuid?).

Codes: `accounting.fx_revaluation_period_not_ended` (409), `accounting.fx_revaluation_closing_rate_missing`
(409), `accounting.fx_revaluation_account_missing` (422), `accounting.fx_revaluation_run_not_found` (404),
`accounting.fx_revaluation_not_current` (409), `accounting.fiscal_period_not_yet_open` (409),
`accounting.fiscal_period_closed` (409), `accounting.fiscal_period_locked` (409),
`accounting.functional_currency_unavailable` (422), `accounting.fiscal_period_not_found` (404), and the
`PostingErrorCodes` posting codes of section E.4 for the journals it posts.

### G.4 Posting rules and versions (`PostingRuleController`, `PostingRuleVersionController`)

| Method  | Path                                  | Permission                                          | Idempotent | Paging                                                          | Success                                                                                                                                                                 |
| ------- | ------------------------------------- | --------------------------------------------------- | ---------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/posting-rules`                      | `posting_rule.view`                                 | no         | keyset (`cursor` = last rule code, `size`, `event_code` filter) | `200` `ApiKeysetPage<PostingRuleResponse>`                                                                                                                              |
| `GET`   | `/posting-rules/{id}`                 | `posting_rule.view`                                 | no         | none                                                            | `200` `PostingRuleResponse`                                                                                                                                             |
| `GET`   | `/posting-rules/{id}/versions`        | `posting_rule.view`                                 | no         | keyset (`cursor` = lowest version number, `size`)               | `200` `ApiKeysetPage<PostingRuleVersionSummaryResponse>`                                                                                                                |
| `POST`  | `/posting-rules`                      | `posting_rule.create`                               | yes        | none                                                            | `201` `PostingRuleResponse`; body `CreatePostingRuleRequest` `{code, name, description?, selector: {event_code, product_class?, currency_code?}}`                       |
| `POST`  | `/posting-rules/{id}/versions`        | `posting_rule.update`                               | yes        | none                                                            | `201` `PostingRuleVersionResponse`; body `CreatePostingRuleVersionRequest` `{effective_from, description?, legs[]}`                                                     |
| `POST`  | `/posting-rules/dry-run`              | `posting_rule.view`                                 | yes        | none                                                            | `PostingRuleDryRunResponse` `{posting_rule_version_id, legs[], problem?}`; body `PostingRuleDryRunRequest` `{event_code, product_class?, posting_date, facts[], mode?}` |
| `GET`   | `/posting-rule-versions/{id}`         | `posting_rule.view`                                 | no         | none                                                            | `200` `PostingRuleVersionResponse`                                                                                                                                      |
| `PATCH` | `/posting-rule-versions/{id}`         | `posting_rule.update`                               | yes        | none                                                            | `200`; body `AmendPostingRuleVersionRequest` (`row_version` required)                                                                                                   |
| `POST`  | `/posting-rule-versions/{id}/submit`  | `posting_rule.submit`                               | yes        | none                                                            | `200`; body `SubmitPostingRuleVersionRequest` `{preview_facts[]}`                                                                                                       |
| `POST`  | `/posting-rule-versions/{id}/approve` | `posting_rule.approve`                              | yes        | none                                                            | `200`; `PostingRuleTransitionRequest` `{reason?}`                                                                                                                       |
| `POST`  | `/posting-rule-versions/{id}/reject`  | `posting_rule.approve`                              | yes        | none                                                            | `200`; `PostingRuleTransitionRequest`                                                                                                                                   |
| `POST`  | `/posting-rule-versions/{id}/cancel`  | `posting_rule.update` **or** `posting_rule.approve` | yes        | none                                                            | `200`; `PostingRuleTransitionRequest`                                                                                                                                   |
| `POST`  | `/posting-rule-versions/{id}/retire`  | `posting_rule.approve`                              | yes        | none                                                            | `200`; `RetirePostingRuleVersionRequest` `{reason?, effective_to?}`                                                                                                     |
| `POST`  | `/posting-rule-versions/{id}/preview` | `posting_rule.view`                                 | yes        | none                                                            | `200` `PostingRuleVersionPreviewResponse`; `PreviewPostingRuleVersionRequest` `{facts[], mode?}`                                                                        |

Fields: `PostingRuleResponse` `{id, code, name, description?, selector: {event_code, product_class?,
currency_code?}, row_version}`; `PostingRuleVersionSummaryResponse` `{id, rule_id, version_number, status,
effective_from, effective_to?, description?, status_reason?, row_version}`; `PostingRuleVersionResponse` as
the summary plus `legs` (`PostingRuleLegResponse[]`: `leg_number`, `side`?, `account_resolution`
(`AccountResolution`: only `FIXED_ACCOUNT`), `account_id`, `amount_source`?, `amount_percentage`, `is_residual`, `is_rounding`,
`narrative`?); `PostingRuleVersionStatus`: `DRAFT`, `PENDING_APPROVAL`, `ACTIVE`, `SUPERSEDED`, `RETIRED`,
`CANCELLED`; `PostingRuleDryRunMode`: `STRICT`, `REPORT_PROBLEM`; `PostingRuleProblemResponse` `{code, detail}`.
Request leg fields: `side` (`PostingSide`), `account_id` (uuid), `amount_source`, `amount_percentage` (strings),
`is_residual` (bool), `narrative`, `rounding` (bool). Financial fact request: `code`, `amount`, `currency_code`,
`position_reference`, `functional_per_unit_rate` (strings).

Codes: `accounting.posting_rule_not_found` (404 for the rule; 422 from the rule-backed leg resolver),
`accounting.posting_rule_version_not_found` (404), `accounting.posting_rule_duplicate` (409),
`accounting.posting_rule_version_in_progress` (409), `accounting.posting_rule_version_not_editable` (409),
`accounting.posting_rule_version_stale` (409), `accounting.posting_rule_transition_not_allowed` (409),
`accounting.posting_rule_selector_overlap` (409), `accounting.posting_rule_window_invalid` (422/409),
`accounting.posting_rule_effective_to_required` (422), `accounting.posting_rule_legs_invalid` (422),
`accounting.posting_rule_preview_required` (422), `accounting.posting_rule_reason_required` (422),
`accounting.posting_rule_self_approval` (403), `accounting.posting_rule_not_the_maker` (403),
`accounting.posting_rule_ambiguous` (409), `accounting.account_not_postable` (422),
`validation_failed` (400) for an amendment with no field to change, and for an over-long description
(`PostingRuleVersionController`).

---

## H. Other reads captured

- `GET /gl-accounts/{id}/balance`: section F.1 (`AccountBalanceResponse`).
- `GET /reports/trial-balance/export`: section F.1 (CSV, `text/csv; charset=UTF-8`, columns in order:
  `account_id, account_code, account_name, account_class, opening_signed, debit_movement, credit_movement,
closing_signed, closing_debit, closing_credit, account_currency_code, account_currency_opening_signed,
account_currency_debit_movement, account_currency_credit_movement, account_currency_closing_signed`;
  a text cell beginning `= + - @`, TAB or CR is prefixed with a single quote).
- Reference data: **no route** serves account classes, usages, designations, sub-ledger kinds, event codes,
  status vocabularies or the currency list (gap AG-5 confirmed). The enums in sections B to G are the
  source of truth for the frontend's hard-coded lists.

---

## I. Index of accounting problem codes (from the throw sites)

Generated from every `ConflictException`, `ForbiddenOperationException`, `InvalidOperationException`,
`InvalidRequestException`, `MissingPermissionException` and `ResourceNotFoundException` constructed in the
accounting module (non-test sources), resolved to the constant's value. The status column is the HTTP status
the exception class produces (section A.6). The site column is the source file that throws it; a code
thrown from several files lists each. Framework codes are in section A.7. Codes a controller raises for
a malformed parameter are `invalid_parameter` (400) and for a body with a missing or inconsistent field
`validation_failed` (400), both listed in A.7.

| `code`                                                       | HTTP    | thrown in                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting.account_not_postable`                            | 422     | GlAccountPostingPolicy:108, ManualJournalService:744, PostingEngine:572, PostingLegsPolicy:284, PostingRuleService:907                                                                                                                                                                                                                                                          |
| `accounting.amount_not_positive`                             | 422     | LegConversionPolicy:270, MoneyPolicy:64                                                                                                                                                                                                                                                                                                                                         |
| `accounting.amount_precision_exceeded`                       | 422     | MoneyPolicy:70                                                                                                                                                                                                                                                                                                                                                                  |
| `accounting.amount_too_large`                                | 422     | MoneyPolicy:94                                                                                                                                                                                                                                                                                                                                                                  |
| `accounting.balance_sheet_unbalanced`                        | 409     | FinancialStatementService:263                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.branch_not_in_organisation`                      | 422     | ControlAccountReconciliationService:566, DailyBalanceProjectionService:377, FinancialStatementService:325, JournalQueries:295, LedgerReportingService:599, ManualJournalService:683                                                                                                                                                                                             |
| `accounting.branch_not_postable`                             | 409     | PostingEngine:465                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.business_date_not_open`                          | 409     | PostingDatePolicy:79                                                                                                                                                                                                                                                                                                                                                            |
| `accounting.business_date_unavailable`                       | 409     | ControlAccountReconciliationService:512, FiscalPeriodCloseReadinessPolicy:133, LedgerReportingService:145, PostingPeriodResolver:302, PostingPeriodResolver:329, PostingRuleGovernance:409                                                                                                                                                                                      |
| `accounting.context_mismatch`                                | 403     | AccountingContextLookup:58, JournalReversalService:263, PostingEngine:435                                                                                                                                                                                                                                                                                                       |
| `accounting.control_account_duplicate`                       | 409     | ChartOfAccountsService:598, ChartOfAccountsService:635                                                                                                                                                                                                                                                                                                                          |
| `accounting.control_account_has_history`                     | 409     | ChartOfAccountsService:513                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.control_account_invalid`                         | 422     | ChartOfAccountsService:559                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.control_account_reference_required`              | 422     | PostingLegsPolicy:334                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.correction_already_replaced`                     | 409     | PostingEngine:659                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.correction_target_not_found`                     | 404     | PostingEngine:621                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.correction_target_not_reversed`                  | 409     | PostingEngine:629                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.currency_invalid`                                | 422     | MoneyPolicy:111, MoneyPolicy:134                                                                                                                                                                                                                                                                                                                                                |
| `accounting.currency_not_supported`                          | 422     | ControlAccountReconciliationService:539                                                                                                                                                                                                                                                                                                                                         |
| `accounting.daily_balance_rebuild_reason_required`           | 422     | DailyBalanceProjectionService:349                                                                                                                                                                                                                                                                                                                                               |
| `accounting.draft_cancel_reason_required`                    | 422     | AccountingControls:157                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_batch_invalid`                     | 422     | ExchangeRateSupport:76                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_currency_functional`               | 422     | ExchangeRateSupport:84                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_invalid`                           | 422     | LegConversionPolicy:175, LegConversionPolicy:52                                                                                                                                                                                                                                                                                                                                 |
| `accounting.exchange_rate_not_found`                         | 404     | ExchangeRateSupport:43                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_not_pending`                       | 409     | ExchangeRateSupport:49                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_not_the_proposer`                  | 403     | ExchangeRateSupport:70                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_outside_tolerance`                 | 422     | DeclaredRatePolicy:112                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_pending`                           | 409     | ExchangeRateSupport:55                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_reason_required`                   | 422     | ExchangeRateService:134                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_reference_missing`                 | 422     | DeclaredRatePolicy:121                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_required`                          | 422     | LegConversionPolicy:203, LegConversionPolicy:262                                                                                                                                                                                                                                                                                                                                |
| `accounting.exchange_rate_self_approval`                     | 403     | ExchangeRateSupport:64                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_tolerance_invalid`                 | 422     | ExchangeRateSupport:93                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.exchange_rate_tolerance_not_approved`            | 409     | ExchangeRateSupport:120                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_not_found`               | 404     | ExchangeRateSupport:100                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_not_pending`             | 409     | ExchangeRateSupport:106                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_not_the_proposer`        | 403     | ExchangeRateSupport:132                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_pending`                 | 409     | ExchangeRateSupport:112                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_reason_required`         | 422     | ExchangeRateToleranceService:148                                                                                                                                                                                                                                                                                                                                                |
| `accounting.exchange_rate_tolerance_retirer_is_approver`     | 403     | ExchangeRateSupport:138                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.exchange_rate_tolerance_self_approval`           | 403     | ExchangeRateSupport:126                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.fiscal_calendar_bounds_invalid`                  | 422     | FiscalCalendarPlanner:186, FiscalCalendarPlanner:283                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_calendar_conflict`                        | 409     | FiscalCalendarService:305                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_calendar_page_invalid`                    | 422     | FiscalCalendarQueryService:163                                                                                                                                                                                                                                                                                                                                                  |
| `accounting.fiscal_calendar_period_count_invalid`            | 422     | FiscalCalendarPlanner:231, FiscalCalendarPlanner:365                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_already_in_state`                  | 409     | FiscalPeriodStateChangeGuard:80                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.fiscal_period_close_not_the_requester`           | 403     | FiscalPeriodCloseRequestService:154                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_close_request_not_found`           | 404     | FiscalPeriodCloseRequestService:390                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_close_request_not_pending`         | 409     | FiscalPeriodCloseRequestService:396                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_close_request_pending`             | 409     | FiscalPeriodCloseRequestService:402                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_close_requires_approval`           | 409     | FiscalPeriodLifecycleService:354                                                                                                                                                                                                                                                                                                                                                |
| `accounting.fiscal_period_close_self_approval`               | 403     | FiscalPeriodCloseRequestService:409                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_closed`                            | 409     | FxRevaluationService:377, PostingPeriodResolver:370                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_lock_timeout`                      | 409     | FiscalPeriodCloseRequestService:362                                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_locked`                            | 409     | FiscalPeriodCloseRequestService:266, FiscalPeriodLifecycleService:410, FiscalPeriodStateChangeGuard:74, FxRevaluationService:384                                                                                                                                                                                                                                                |
| `accounting.fiscal_period_name_invalid`                      | 422     | FiscalCalendarPlanner:322                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_period_not_contiguous`                    | 422     | FiscalCalendarPlanner:249, FiscalCalendarPlanner:401                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_not_ended`                         | 409     | FiscalPeriodCloseReadinessPolicy:104                                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_not_found`                         | 404/409 | FinancialStatementService:295, FiscalCalendarQueryService:111, FiscalCalendarQueryService:131, FiscalCalendarQueryService:62, FiscalCalendarQueryService:80, FiscalCalendarService:149, FiscalPeriodLifecycleService:251, FiscalPeriodStateChangeGuard:88, FxRevaluationService:498, LedgerReportingService:552, PostingPeriodResolver:348, PostingPeriodResolver:377           |
| `accounting.fiscal_period_not_yet_open`                      | 409     | FxRevaluationService:370, PostingPeriodResolver:365                                                                                                                                                                                                                                                                                                                             |
| `accounting.fiscal_period_outside_year`                      | 422     | FiscalCalendarPlanner:373                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_period_pending_manual_journals`           | 409     | FiscalPeriodCloseReadinessPolicy:111                                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_previous_not_closed`               | 409     | FiscalPeriodCloseReadinessPolicy:143                                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_reason_required`                   | 422     | FiscalPeriodCloseRequestService:249, FiscalPeriodLifecycleService:432                                                                                                                                                                                                                                                                                                           |
| `accounting.fiscal_period_reconciliation_break`              | 409     | FiscalPeriodCloseReadinessPolicy:122                                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_period_self_approval`                     | 403     | FiscalPeriodLifecycleService:468                                                                                                                                                                                                                                                                                                                                                |
| `accounting.fiscal_period_too_long`                          | 422     | FiscalCalendarPlanner:297                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_period_transition_not_allowed`            | 409     | FiscalPeriodCloseRequestService:273, FiscalPeriodLifecycleService:422                                                                                                                                                                                                                                                                                                           |
| `accounting.fiscal_period_trial_balance_unbalanced`          | 409     | FiscalPeriodCloseReadinessPolicy:183                                                                                                                                                                                                                                                                                                                                            |
| `accounting.fiscal_year_code_taken`                          | 409     | FiscalCalendarService:234                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_year_identity_invalid`                    | 422     | FiscalCalendarService:286                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_year_overlaps`                            | 409     | FiscalCalendarService:242                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fiscal_year_too_long`                            | 422     | FiscalCalendarPlanner:311                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.functional_amount_mismatch`                      | 422     | LegConversionPolicy:240                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.functional_amount_rounds_to_zero`                | 422     | LegConversionPolicy:228                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.functional_currency_changed`                     | 409     | PostingEngine:531                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.functional_currency_lock_timeout`                | 409     | JooqAccountingLedgerActivity:50                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.functional_currency_unavailable`                 | 409/422 | ControlAccountReconciliationService:473, DailyBalanceProjectionService:620, ExchangeRateService:77, ExchangeRateToleranceService:296, FinancialStatementService:365, FxRevaluationService:492, GlAccountCurrencyPolicy:231, LedgerReportingService:618, ManualJournalService:782, PostingEngine:526, PostingEngine:542, PostingRuleService:545, RuleBackedPostingLegResolver:51 |
| `accounting.fx_revaluation_account_missing`                  | 422     | FxRevaluationService:418                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.fx_revaluation_account_restricted`               | 422     | GlAccountPostingPolicy:53                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.fx_revaluation_closing_rate_missing`             | 409     | FxRevaluationCloseCheck:40, FxRevaluationService:396                                                                                                                                                                                                                                                                                                                            |
| `accounting.fx_revaluation_not_current`                      | 409     | FxRevaluationCloseCheck:50                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.fx_revaluation_period_not_ended`                 | 409     | FxRevaluationService:355                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.fx_revaluation_run_not_found`                    | 404     | FxRevaluationService:241                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.fx_rounding_line_invalid`                        | 422     | LegConversionPolicy:120                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.gl_account_concurrent_change`                    | 409     | GlAccountLifecycleService:280                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.gl_account_designation_invalid`                  | 422     | GlAccountCurrencyPolicy:144                                                                                                                                                                                                                                                                                                                                                     |
| `accounting.gl_account_designation_taken`                    | 409     | ChartOfAccountsService:590, GlAccountCurrencyPolicy:219                                                                                                                                                                                                                                                                                                                         |
| `accounting.gl_account_duplicate_code`                       | 409     | ChartOfAccountsService:606, ChartOfAccountsService:649                                                                                                                                                                                                                                                                                                                          |
| `accounting.gl_account_has_children`                         | 409     | GlAccountDeactivationPolicy:145                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.gl_account_has_open_drafts`                      | 409     | GlAccountDeactivationPolicy:159                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.gl_account_has_open_position`                    | 409     | GlAccountDeactivationPolicy:174, GlAccountDeactivationPolicy:199                                                                                                                                                                                                                                                                                                                |
| `accounting.gl_account_header_not_postable`                  | 422     | ChartOfAccountsService:538                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.gl_account_invalid_page_size`                    | 422     | ChartOfAccountsService:279                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.gl_account_invalid_parent`                       | 404     | ChartOfAccountsService:338                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.gl_account_monetary_class_invalid`               | 422     | GlAccountCurrencyPolicy:115                                                                                                                                                                                                                                                                                                                                                     |
| `accounting.gl_account_monetary_flag_fixed`                  | 409     | GlAccountCurrencyPolicy:100                                                                                                                                                                                                                                                                                                                                                     |
| `accounting.gl_account_not_amendable`                        | 409     | ChartOfAccountsService:205, ChartOfAccountsService:452                                                                                                                                                                                                                                                                                                                          |
| `accounting.gl_account_not_found`                            | 404     | ChartOfAccountsService:164, ChartOfAccountsService:661, ControlAccountReconciliationService:458, DailyBalanceProjectionService:370, GlAccountLifecycleService:250, LedgerReportingService:611                                                                                                                                                                                   |
| `accounting.gl_account_not_the_maker`                        | 403     | GlAccountLifecycleService:492                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.gl_account_position_frozen`                      | 409     | ChartOfAccountsService:428                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.gl_account_reason_required`                      | 422     | GlAccountLifecycleService:393                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.gl_account_referenced_by_active_rule`            | 409     | GlAccountDeactivationPolicy:231                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.gl_account_self_approval`                        | 403     | GlAccountLifecycleService:371, GlAccountLifecycleService:379                                                                                                                                                                                                                                                                                                                    |
| `accounting.gl_account_stale`                                | 409     | ChartOfAccountsService:184                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.gl_account_transition_not_allowed`               | 409     | GlAccountLifecycleService:320                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.history_page_invalid`                            | 422     | HistoryPage:35                                                                                                                                                                                                                                                                                                                                                                  |
| `accounting.journal_already_reversed`                        | 409     | JournalReversalService:329                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.journal_not_found`                               | 404     | JournalController:260, JournalQueries:311, JournalReversalService:308, LedgerReportingService:426, LedgerReportingService:442                                                                                                                                                                                                                                                   |
| `accounting.journal_self_reversal`                           | 403     | JournalReversalService:373                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.journal_sequence_missing`                        | 409     | PostingEngine:754                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.journal_total_too_large`                         | 422     | PostingLegsPolicy:368                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.leg_currency_not_account_currency`               | 422     | PostingLegsPolicy:241                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.manual_journal_branch_mismatch`                  | 403     | ManualJournalService:557                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.manual_journal_external_reference_invalid`       | 422     | ManualJournalPolicy:94                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.manual_journal_lines_invalid`                    | 422     | ManualJournalPolicy:125, ManualJournalPolicy:131                                                                                                                                                                                                                                                                                                                                |
| `accounting.manual_journal_not_editable`                     | 409     | ManualJournalService:238                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.manual_journal_not_found`                        | 404     | ManualJournalDraftPatchService:49, ManualJournalService:874                                                                                                                                                                                                                                                                                                                     |
| `accounting.manual_journal_not_the_maker`                    | 403     | ManualJournalService:638                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.manual_journal_reason_required`                  | 422     | ManualJournalPolicy:109, ManualJournalPolicy:116                                                                                                                                                                                                                                                                                                                                |
| `accounting.manual_journal_self_approval`                    | 403     | ManualJournalService:665                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.manual_journal_stale`                            | 409     | ManualJournalPolicy:69, ManualJournalService:522                                                                                                                                                                                                                                                                                                                                |
| `accounting.manual_journal_transition_not_allowed`           | 409     | ManualJournalService:617                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.no_active_context`                               | 422     | RequestContextAccountingLookup:42                                                                                                                                                                                                                                                                                                                                               |
| `accounting.not_a_control_account`                           | 422     | ControlAccountReconciliationService:463                                                                                                                                                                                                                                                                                                                                         |
| `accounting.organisation_not_postable`                       | 409     | PostingEngine:448                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.page_size_out_of_range`                          | 422     | ControlAccountReconciliationService:437, PostingLineageService:110                                                                                                                                                                                                                                                                                                              |
| `accounting.posting_date_in_future`                          | 422     | PostingDatePolicy:102                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.posting_request_conflict`                        | 409     | PostingEngine:727                                                                                                                                                                                                                                                                                                                                                               |
| `accounting.posting_request_field_invalid`                   | 400     | PostingRequestBounds:93                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.posting_retries_exhausted`                       | 409     | PostingTransactionBoundary:176                                                                                                                                                                                                                                                                                                                                                  |
| `accounting.posting_rule_ambiguous`                          | 409     | RuleBackedPostingLegResolver:87                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.posting_rule_duplicate`                          | 409     | PostingRuleService:948                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_effective_to_required`              | 422     | PostingRuleService:389                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_fact_currency_conflict`             | 422     | ExchangeRulePolicy:47                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.posting_rule_fact_duplicated`                    | 422     | PostingFacts:30                                                                                                                                                                                                                                                                                                                                                                 |
| `accounting.posting_rule_fact_missing`                       | 422     | PostingRulePolicy:187                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.posting_rule_fact_unused`                        | 422     | PostingRulePolicy:177                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.posting_rule_legs_invalid`                       | 422     | ExchangeRulePolicy:61, PostingRuleRequestMapping:41, PostingRuleService:837, PostingRuleService:860                                                                                                                                                                                                                                                                             |
| `accounting.posting_rule_legs_never_balance`                 | 422     | PostingRulePolicy:123                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.posting_rule_legs_one_sided`                     | 422     | PostingRulePolicy:72                                                                                                                                                                                                                                                                                                                                                            |
| `accounting.posting_rule_not_found`                          | 404/422 | PostingRuleQueryService:142, PostingRuleService:752, RuleBackedPostingLegResolver:120, RuleBackedPostingLegResolver:96                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_not_the_maker`                      | 403     | PostingRuleGovernance:54                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.posting_rule_preview_required`                   | 422     | PostingRuleService:264                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_reason_required`                    | 422     | PostingRuleService:936                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_selector_overlap`                   | 409     | PostingRuleGovernance:389                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.posting_rule_self_approval`                      | 403     | PostingRuleGovernance:188                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.posting_rule_split_without_residual`             | 422     | PostingRulePolicy:88                                                                                                                                                                                                                                                                                                                                                            |
| `accounting.posting_rule_transition_not_allowed`             | 409     | PostingRuleService:763                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_version_in_progress`                | 409     | PostingRuleService:148                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_version_not_editable`               | 409     | PostingRuleService:193                                                                                                                                                                                                                                                                                                                                                          |
| `accounting.posting_rule_version_not_found`                  | 404     | PostingRuleDraftPatchService:66, PostingRuleQueryService:107, PostingRuleService:956                                                                                                                                                                                                                                                                                            |
| `accounting.posting_rule_version_stale`                      | 409     | PostingRuleGovernance:421, PostingRuleService:708                                                                                                                                                                                                                                                                                                                               |
| `accounting.posting_rule_window_invalid`                     | 409/422 | PostingRuleGovernance:213, PostingRuleGovernance:245, PostingRuleGovernance:292, PostingRuleGovernance:322, PostingRuleGovernance:330, PostingRuleService:401                                                                                                                                                                                                                   |
| `accounting.profit_and_loss_account_currency_not_functional` | 422     | GlAccountCurrencyPolicy:176                                                                                                                                                                                                                                                                                                                                                     |
| `accounting.projection_range_invalid`                        | 409     | DailyBalanceProjectionService:635, DailyBalanceProjectionService:642                                                                                                                                                                                                                                                                                                            |
| `accounting.reconciliation_date_in_future`                   | 422     | ControlAccountReconciliationService:517                                                                                                                                                                                                                                                                                                                                         |
| `accounting.reconciliation_not_a_break`                      | 409     | ControlAccountReconciliationService:396                                                                                                                                                                                                                                                                                                                                         |
| `accounting.reconciliation_reason_required`                  | 422     | ControlAccountReconciliationService:377                                                                                                                                                                                                                                                                                                                                         |
| `accounting.reconciliation_run_not_found`                    | 404     | ControlAccountReconciliationService:320                                                                                                                                                                                                                                                                                                                                         |
| `accounting.reconciliation_self_resolution`                  | 403     | ControlAccountReconciliationService:412                                                                                                                                                                                                                                                                                                                                         |
| `accounting.report_cursor_invalid`                           | 422     | LedgerPageCursors:140                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.report_cursor_stale`                             | 422     | LedgerReportingService:411                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.report_export_too_large`                         | 400     | TrialBalanceExportService:77                                                                                                                                                                                                                                                                                                                                                    |
| `accounting.report_page_size_invalid`                        | 422     | LedgerReportingService:586                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.report_range_invalid`                            | 422     | ExchangeRateService:193, ManualJournalQueryService:63, ReportWindowPolicy:37                                                                                                                                                                                                                                                                                                    |
| `accounting.report_range_too_wide`                           | 422     | ReportWindowPolicy:43                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.report_scope_invalid`                            | 422     | FinancialStatementService:288, FinancialStatementService:311, LedgerReportingService:545, LedgerReportingService:569                                                                                                                                                                                                                                                            |
| `accounting.reversal_branch_mismatch`                        | 403     | JournalReversalService:286                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.reversal_date_before_original`                   | 422     | JournalReversalService:349                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.reversal_not_reversible`                         | 422     | JournalReversalService:319                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.reversal_reason_required`                        | 422     | JournalReversalService:238                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.snapshot_isolation_unavailable`                  | 409     | JooqReconciliationAdapters:75                                                                                                                                                                                                                                                                                                                                                   |
| `accounting.source_module_reserved`                          | 403     | DefaultPostingService:114                                                                                                                                                                                                                                                                                                                                                       |
| `accounting.statement_cursor_invalid`                        | 422     | SubledgerStatements:116                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.statement_cursor_stale`                          | 422     | SubledgerStatements:374                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.statement_page_size_invalid`                     | 422     | SubledgerStatements:257                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.statement_window_invalid`                        | 422     | SubledgerStatements:249                                                                                                                                                                                                                                                                                                                                                         |
| `accounting.subledger_balance_precision`                     | 422     | ControlAccountReconciliationService:489                                                                                                                                                                                                                                                                                                                                         |
| `accounting.subledger_detail_invalid`                        | 422     | SubledgerDetailPolicy:83                                                                                                                                                                                                                                                                                                                                                        |
| `accounting.subledger_provider_missing`                      | 409     | SubledgerProofProviderRegistry:68                                                                                                                                                                                                                                                                                                                                               |
| `accounting.subledger_reference_invalid`                     | 422     | PostingRulePolicy:291                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.system_actor_refused`                            | 403     | AccountingControls:85                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.transaction_date_in_future`                      | 422     | PostingDatePolicy:114                                                                                                                                                                                                                                                                                                                                                           |
| `accounting.trial_balance_unbalanced`                        | 409     | LedgerReportingService:518                                                                                                                                                                                                                                                                                                                                                      |
| `accounting.unbalanced_posting`                              | 422     | ManualJournalPolicy:166, PostingLegsPolicy:257, PostingLegsPolicy:362                                                                                                                                                                                                                                                                                                           |

## People, accounts and journals on a record

Every record that names people by a bare id (`created_by`, `decided_by` and the like) also has `people`:
`[{"id", "display_name"}]`, on every read and `null` on the answer of a write. `lib/api/people.ts` collects them, so
`resolveUserNames` names them for a reader without `user.view`.

- A fiscal period's own read has `closed_by` (`{"id", "display_name"}` or null), who may neither reopen nor lock it.
- A manual journal has `functional_currency_code`.
- A posted journal has `posting_journals` (`[{"journal_entry_id", "entry_number", "branch_id"}]`, the first one first; only
  those the reader may see) and `reversed_only_by` (a module's name or null). Both are null on the answer of a reversal.
- An opening batch's own read has `journals`, and an appropriation's has `journal`, both of the same shape.
- An opening line, an appropriation line, a mapping and a revaluation line have `account_code` and `account_name`.

## Deciding on what was read

- Submit, approve and reject (return) of an opening batch, an appropriation, a mapping set and a posting rule version
  take an optional `row_version`, and so do cancel and retire of the last two. A record that changed since is refused with
  its own `..._stale` (409), after its status is judged. The frontend always sends the version its page showed.
- A refusal about one rate of a proposal names it: `violations: [{"field": "rates[2]"}]`.
- An appropriation's own read has `limits` while it is a draft or pending: `minimum_percent`, `minimum_reserve` and
  `retained_earnings`, as things stand now, each null when nobody can give it.
- `POST /surplus-appropriations/{id}/cancel-stranded` (`accounting_draft.cancel`, tenant-wide, a required `reason`)
  cancels a draft whose maker has left.

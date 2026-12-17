# Chart of accounts (slice 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A permission-driven chart of accounts: a cursor-paginated flat list with the `control` filter, an account record, and create, edit, submit, approve, reject, deactivate and cancel-stranded-draft actions.

**Architecture:** `modules/accounting/chart/` mirrors `modules/administration/branches/` (contract, service, query, rules, actions, components). Reads go through `apiGet` with a snake_case zod schema; mutations are Server Actions on `runServerAction` with the form's minted idempotency key. The list is the first consumer of the cursor kit from slice 1.

**Tech Stack:** Next.js 16, MUI v9, zod, React Hook Form with the zod resolver, vitest, Playwright against the fake API.

**Spec:** `docs/superpowers/specs/2026-12-16-accounting-module-design.md`; wire contract section B of `docs/superpowers/specs/2026-12-16-accounting-api-contract.md` (every field, enum and problem code below is copied from it).

## Global Constraints

All of slice 1's Global Constraints apply (`2026-12-16-accounting-01-foundation.md`), plus:

- Routes: list `/accounting/accounts`, record `/accounting/accounts/[accountId]`, create `/accounting/accounts/new`, edit `/accounting/accounts/[accountId]/edit`. Nav item: `{ href: '/accounting/accounts', label: 'Chart of accounts', requiresAny: ['gl_account.view'], tenantWide: true }`, inserted after Overview.
- Mutation gating: `withViews([code])` and `canAllTenantWide` on `permissionHolder(profile)`. As built (review ruling): an action the holder's code allows but the account's status blocks is shown disabled with its reason (`BlockedButton`); an action whose code the holder lacks is not shown. Edit is allowed on DRAFT and ACTIVE accounts (an active account changes only name, description and monetary, contract B.3).
- Wire names are snake_case; the camelCase transform lives only in `chart-contract.ts`. `is_contra_account`, `is_control_account`, `is_monetary` keep the `is_` prefix on the wire. Unknown enum values parse (open strings) and display as `Unknown (CODE)`.
- Cursor lists: size from `PAGE_SIZES` (the list's default is 25 only if 25 is in `PAGE_SIZES`; otherwise 20). Contract A.2: an empty page with `next_cursor: null` is the end, not an error; GL `next_cursor` is the last account **code** and is returned for any full page.
- Problem codes become named failures in each action (never a raw backend message): `gl_account_duplicate_code`, `gl_account_self_approval`, `gl_account_not_the_maker`, `gl_account_not_amendable`, `gl_account_position_frozen`, `gl_account_has_children`, `gl_account_has_open_drafts`, `gl_account_has_open_position`, `gl_account_referenced_by_active_rule`, `gl_account_designation_taken`, `gl_account_structurally_immutable`, `gl_account_hierarchy_cycle`, `gl_account_class_mismatch`, `gl_account_parent_not_active`, `gl_account_stale`, `gl_account_transition_not_allowed`, `control_account_duplicate`, `currency_invalid`, `functional_currency_unavailable`, `reason_required`/`reason_too_long`.
- Reference data lives in `modules/accounting/reference-data.ts` (AG-5), each table citing its backend enum, pinned by `reference-data.test.ts`.

## Review Focus

1. A cursor the backend refuses (400 `invalid_parameter`) or a hand-edited `trail`: the list shows the first page and a one-line note, never an error page.
2. The page after a full last page is empty with `next_cursor: null`: no empty-state flash; Next is disabled.
3. A maker approving their own account: the platform's `gl_account_self_approval` 403 is shown as a named, non-destructive message and the dialog keeps its typed reason.
4. A retry after a failed submit reuses the same idempotency key (replay, not a second change).
5. Account codes or names with unusual characters (`.`, `_`, `-`, long names at 375 px) never overflow the page.

---

### Task 1: Reference data, contract, query and service (reads)

**Files:**

- Create: `modules/accounting/reference-data.ts`, `modules/accounting/chart/chart-contract.ts`, `chart-query.ts`, `chart-service.ts`
- Test: `reference-data.test.ts`, `chart/chart-contract.test.ts`, `chart/chart-query.test.ts`, `chart/chart-service.test.ts`

**Interfaces:**

- Consumes: `keysetPageSchema`, `parseCursorPaging` (`lib/api/cursor-paging.ts`), `apiGet` (`lib/api/tenant-api.ts`), `uuidSchema` (`lib/api/wire.ts`).
- Produces: `reference-data.ts` exporting `ACCOUNT_CLASSES`, `ACCOUNT_USAGES`, `GL_ACCOUNT_STATUSES`, `DESIGNATIONS`, `CONTROL_SUBLEDGER_KINDS`, each `readonly { value: string; label: string }[]`, and `labelFor(table, value): string` (returns `Unknown (VALUE)` for an unknown one); `statusTone(status: string): 'success' | 'warning' | 'neutral' | 'error' | 'info'` (use the existing `StatusChip` tone names). `chart-contract.ts` exporting `glAccountSchema` (output `GlAccount`: `id, code, name, accountClass, usage, status, normalBalance, parentAccountId, description, isContraAccount, manualPostingAllowed, isControlAccount, controlSubledgerKind, currencyCode, designation, isMonetary, statusReason, rowVersion`), `glAccountPageSchema = keysetPageSchema(glAccountSchema)`, `ancestrySchema` (`{ items }`). `chart-query.ts` exporting `parseChartQuery(params: URLSearchParams): { cursor: string | null; trail: readonly string[]; size: number; control: boolean | null; malformed: boolean }`. `chart-service.ts` exporting `listGlAccounts(query): Promise<CursorPage<GlAccount>>`, `getGlAccount(id): Promise<GlAccount>`, `getAncestry(id): Promise<GlAccount[]>`.

- [ ] **Step 1: Write failing tests.** `chart-contract.test.ts` parses a full wire account (all 18 fields, `is_` prefixes, nullable fields as `null`) into camelCase and tolerates an unknown `status`; rejects a missing `id`. `chart-query.test.ts`: `control=true|false|absent`, junk `control=x` is `null`, malformed trail sets the flag. `chart-service.test.ts` (mock `apiGet`): the list requests `/accounting/gl-accounts?size=25` and adds `cursor` and `control` only when set; `getAncestry` requests `/accounting/gl-accounts/{id}/ancestry` (check the exact prefix `apiGet` adds from an existing service test). `reference-data.test.ts` pins each table to the contract's B.4 values (copy the arrays into the test) and asserts `labelFor` of an unknown value.
- [ ] **Step 2:** Run `pnpm vitest run modules/accounting`; expected: new tests FAIL.
- [ ] **Step 3:** Implement the files; labels are plain words (`HEADER` is "Header", `POSTABLE` is "Postable", `FX_ROUNDING` is "FX rounding", and so on).
- [ ] **Step 4:** Run the same command; expected: PASS. Commit `feat(accounting): add the chart of accounts reads and reference data`.

### Task 2: Rules and Server Actions (writes)

**Files:**

- Create: `modules/accounting/chart/chart-rules.ts`, `chart-actions.ts`, `chart-form-schema.ts`
- Test: `chart-rules.test.ts`, `chart-actions.test.ts`, `chart-form-schema.test.ts`

**Interfaces:**

- Consumes: `withViews`, `canAllTenantWide`, `ownAccessBlocked`-style helpers from `auth/`, `runServerAction`, `apiPost`, `apiPatch`, `describeProblem`, the `grantKey`-style idempotency pattern from `modules/administration/roles/role-actions.ts`, `branch-actions.ts` as the shape to mirror.
- Produces: `chart-rules.ts`: `type AccountAction = 'edit' | 'submit' | 'approve' | 'reject' | 'deactivate' | 'cancel'`; `accountActionState(holder: PermissionHolder, account: Pick<GlAccount, 'status'>, action: AccountAction): { allowed: boolean; reason?: string }` (status gates: edit and submit and cancel need `DRAFT`; approve and reject need `PENDING_APPROVAL`; deactivate needs `ACTIVE`; permission gates: `gl_account.update|submit|approve|approve|deactivate` and `accounting_draft.cancel`, each with its view pair via `withViews`, tenant-wide; reasons are one plain sentence each, e.g. "This account is not a draft."); `canCreateAccount(holder): boolean`; `REASON_REQUIRED: readonly AccountAction[]` (`reject`, `deactivate`, `cancel`). `chart-form-schema.ts`: `accountFormSchema` (zod, mirrors B.3: code `^[A-Za-z0-9._-]+$` 1-32, name non-blank 1-200, class, usage, parent optional uuid, description at most 1000, booleans, control kind optional, currency `^[A-Z]{3}$` optional, designation optional, monetary optional) and `type AccountFormValues`. `chart-actions.ts` Server Actions: `createAccountAction`, `updateAccountAction(accountId, …)`, `transitionAccountAction(accountId, action, …)`; each takes the form's idempotency key, returns `ActionResult` with `fieldErrors` merged via `applyFieldErrors`, and the named failures from Global Constraints.

- [ ] **Step 1: Write failing tests.** Rules: a holder of `gl_account.approve` without `gl_account.view` is blocked (view pair); a branch-only grant does not count (tenant-wide); status gates with their reasons; `reject`/`deactivate`/`cancel` require a reason. Actions (mock `apiPost`/`apiPatch`): create posts the snake_case body with the supplied key; a 409 `accounting.gl_account_duplicate_code` becomes a `code` field error "That account code is already in use."; a 403 `accounting.gl_account_self_approval` becomes the named failure "You can't approve an account you submitted."; a thrown redirect is rethrown via `unstable_rethrow` first (see the AGENTS.md reducer rule); the key is forwarded unchanged on a retry.
- [ ] **Step 2:** Run `pnpm vitest run modules/accounting/chart`; expected: FAIL.
- [ ] **Step 3:** Implement. Approve, reject, submit and deactivate bodies carry only `reason`; cancel posts to `/cancel`.
- [ ] **Step 4:** Run the same command; expected: PASS. Commit `feat(accounting): add the chart of accounts rules and actions`.

### Task 3: Fake API for the chart

**Files:**

- Create: `e2e/fake-api/routes/gl-accounts.mts`
- Modify: `e2e/fake-api/routes/accounting.mts` (spread the new routes), `e2e/fake-api/state.mts` (a `glAccounts` store per run), `e2e/fake-api-accounting.spec.ts` (API cases)

**Interfaces:**

- Produces: the routes of contract B.1 for `GET /accounting/gl-accounts` (keyset by code order, `control` filter, `cursor` = last code, `size` 1-100 with 422 `accounting.gl_account_invalid_page_size`, malformed cursor 400 `invalid_parameter`, cancelled drafts omitted), `GET /{id}`, `GET /{id}/ancestry`, `POST` (201, `Location`, 409 duplicate code, 422 validation), `PATCH` (status rules from B.3), and the five transitions with the maker-checker rules: approve by the submitter is 403 `accounting.gl_account_self_approval`; edit of another author's draft is 403 `gl_account_not_the_maker`; reason checks; every mutation honours `Idempotency-Key` through the existing `idempotency.mts`; permissions enforced per route (403 `forbidden` when the code is missing). A seed of 60 accounts in a 3-level hierarchy (statuses mixed, five control accounts, one `PENDING_APPROVAL`, one `DRAFT`) so the list spans three pages at size 25, each seed made per run (no shared mutable state).

- [ ] **Step 1: Write failing API tests** in `e2e/fake-api-accounting.spec.ts`: three pages of 25 chain by `next_cursor` and end with `null`; `control=true` returns only control accounts; a bad cursor is 400; create then approve-by-maker is 403 and approve-by-approver is 200 `ACTIVE`; replaying one `Idempotency-Key` returns the stored response.
- [ ] **Step 2:** Run `pnpm exec playwright test e2e/fake-api-accounting.spec.ts` (after `pnpm build:e2e`; export the CI env vars first); expected: new cases FAIL.
- [ ] **Step 3:** Implement the routes in erasable TypeScript (relative `.mts` imports, `import type`).
- [ ] **Step 4:** Run the same command; expected: PASS. Commit `test(accounting): add the chart of accounts to the fake API`.

### Task 4: Pages and components

**Files:**

- Create under `app/(authenticated)/accounting/accounts/`: `page.tsx`, `new/page.tsx`, `[accountId]/page.tsx`, `[accountId]/edit/page.tsx`, `loading.tsx`; under `modules/accounting/chart/components/`: `chart-table.tsx`, `account-form.tsx`, `account-actions.tsx`, `account-record.tsx`
- Modify: `modules/accounting/accounting-navigation.ts` (+ its test)
- Test: a `.test.tsx` per component and page

**Interfaces:**

- Consumes: Tasks 1-2, `CursorPaginationBar`, `ListToolbar`, `RecordHero`, `RecordTabs`, `StatusChip`, `BlockedButton`, `ReasonDialog`, `ConfirmDialog`, `ErrorState`, `ForbiddenState`, `load()`.
- Produces: the list page (server component): `parseChartQuery`, `load(listGlAccounts(...))`, a table (code, name, class, usage, status chip, control, currency) with the `control` filter in `ListToolbar`, `CursorPaginationBar nextCursor shown`, a first-page note when `malformed` or the backend refuses the cursor, empty state "No accounts yet" with "New account" when allowed; the record page: `RecordHero` (code, name, status chip), tabs Details (all fields via `description-list`), Hierarchy (ancestry as a breadcrumb list with links), a `status_reason` line when present, and the action bar from `accountActionState`; create/edit pages with `AccountForm` (React Hook Form, zod resolver, `applyFieldErrors`, idempotency key minted on mount and forwarded, fields disabled per status rule where known); `ForbiddenState` when the holder lacks `gl_account.view`. One `h1` per page.

- [ ] **Step 1: Write failing tests.** Table: renders rows and the pagination bar with `nextCursor`; the note on a malformed trail; action bar disables Approve with the reason for a non-pending account; the form shows a `code` field error from the action result; the record page renders the breadcrumb and `status_reason`.
- [ ] **Step 2:** Run `pnpm vitest run modules/accounting "app/(authenticated)/accounting"`; expected: FAIL.
- [ ] **Step 3:** Implement. Server components fetch; client components are only the form, the action bar and the pagination bar. Plain-object `sx` and dotted palette strings; no function props from Server to Client.
- [ ] **Step 4:** Run the same command and `pnpm check`; expected: PASS and clean. Commit `feat(accounting): add the chart of accounts pages`.

### Task 5: End-to-end, accessibility, screenshots and docs

**Files:**

- Create: `e2e/accounting-chart.spec.ts`
- Modify: `README.md`, the plan index, `docs/backend-accounting-gaps.md` (record anything new found)

- [ ] **Step 1: Write the specs.** As the all-roles member: the list shows 25 rows; Next, Next, Previous, Previous returns to the first page and the URL carries `cursor`/`trail` accordingly and survives a reload; `control` filter; open a record, see ancestry; create an account, submit it, and (second member, the approver, with `authenticate(..., 'accounting-as-approver')`) approve it; the maker approving their own account shows the named refusal and keeps the typed reason; reject needs a reason; deactivate; a member without `gl_account.view` sees the forbidden state; axe clean (light/dark, 1280/375) on list and record.
- [ ] **Step 2:** `pnpm build:e2e` then `pnpm exec playwright test e2e/accounting-chart.spec.ts`; expected: PASS; then the full `pnpm test:e2e` and `pnpm check`: both clean.
- [ ] **Step 3:** Capture screenshots into `pr-assets/accounting/accounting-02-chart/` (list light/dark/mobile, record with actions, create form with a field error, forbidden) and put them in the PR body.
- [ ] **Step 4:** Update the README tree and the index; commit `test(accounting): cover the chart of accounts end to end`; push; open the PR stacked on slice 1.

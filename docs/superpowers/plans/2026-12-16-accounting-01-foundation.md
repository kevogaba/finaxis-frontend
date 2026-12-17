# Accounting foundation (slice 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the `/accounting` workspace shell (navigation, switcher entry, permission gating, a capabilities overview) plus the shared pieces every later slice needs: the cursor list kit, exact-decimal money and wire-date helpers, and the fake-API scaffold.

**Architecture:** Accounting is a route-level workspace inside the tenant context (spec "Workspace and routing"): the shell picks its navigation from the pathname, not from `ApplicationContextModule`, which stays organisation-derived. Navigation shows only pages that exist (each later slice adds its item). The cursor kit mirrors `TablePaginationBar`/`useListNavigation` for keyset lists, keeping state in the URL.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before touching routing), MUI v9 + Tailwind layout only, zod, vitest + Testing Library, Playwright e2e against the fake API.

**Spec:** `docs/superpowers/specs/2026-12-16-accounting-module-design.md`

## Global Constraints

- Run `pnpm check` after each task's implementation and `pnpm test:e2e` for UI tasks; pre-commit runs prettier, lint, typecheck and unit tests (AGENTS.md).
- No `@ts-ignore`, unsafe `any`, or disabled lint rules. No new UI/state library and **no decimal library** (spec "Money").
- MUI theme tokens, not raw colours; Tailwind for layout only; Server Components by default, `'use client'` as narrow as possible.
- Never pass function props or pre-built elements from a Server Component into a Client Component (AGENTS.md). Navigation items carry icon components, so registries are imported client-side in `AppShell`.
- Every list is server-paginated with URL state; keyset lists route URL rewrites through `useListNavigation()` (never ad-hoc `URLSearchParams` plus `router.push`).
- Money is a decimal string end to end; query dates are `dd-MM-yyyy` on the wire (AG-6).
- Fake-API files run under plain `node`: relative `.mts` imports, `import type`, erasable TypeScript only. Never add backend fixtures to app code.
- One `h1` per page; axe clean; each test mints its own fake-API run.
- Commit footer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01BmAN9q2zAzF3kmzBTd4mCA`.

## Review Focus

1. A user holding only a branch-scoped `journal.view` or `accounting_report.view`: the switcher tile and nav items must still appear (target-aware reads), while tenant-wide-only items stay hidden.
2. A user with no accounting permission opening `/accounting` directly: an inline forbidden state, not an error page or a redirect loop.
3. A platform-context user opening `/accounting`: redirected to `/platform-admin`, as `/admin` does.
4. A cursor in the URL that the backend rejects, or a hand-edited `trail`: the list falls back to its first page with a note and never throws.
5. Amounts above 2^53, differing scales (`10.5` vs `10.50`), negatives, and zero (`0.00` vs `-0.00`): exact results, no floating point.

---

### Task 1: Contract capture and cursor behaviour (docs only)

**Files:**

- Create: `docs/superpowers/specs/2026-12-16-accounting-api-contract.md`
- Modify: `docs/backend-accounting-gaps.md` (AG-6, AG-7)

**Interfaces:**

- Produces: contract §A (conventions) that Tasks 5-8 and every later slice cite: keyset and page envelope field names, the date format of **responses** as well as queries, decimal and currency fields, the problem `code` for an invalid or foreign cursor, the idempotency header, and per-route cursor semantics.

- [ ] **Step 1:** Read, in `/home/user/kevogaba/finaxis-platform` (clone fresh if absent, `git rev-parse HEAD` recorded): `common/web/api/ApiPage.kt`, `accounting/adapter/inbound/web/dto/*.kt`, the keyset controllers (`GlAccountController`, `ManualJournalController`, `JournalController`, `PostingRuleController`, `ControlAccountReconciliationController`, `ReportController` ledger route) and the cursor types they use (`JournalSearchCursor`, `LedgerPageCursors`, and each remaining list's cursor class).
- [ ] **Step 2:** Write contract §A with the platform commit, and one table row per keyset route: cursor kind (plain tuple or sealed), caller-bound or not, bound to `size` or not, the status and problem `code` returned for a malformed or foreign cursor.
- [ ] **Step 3:** Update AG-7 with the findings (known so far: the journal search cursor is a plain `(posting_date, id)` pair, not caller-bound; the ledger cursor is sealed and caller-bound) and AG-6 with whether response dates are ISO or `dd-MM-yyyy`.
- [ ] **Step 4:** Run `npx prettier --check docs/superpowers/specs/2026-12-16-accounting-api-contract.md docs/backend-accounting-gaps.md`; expected: all matched files use Prettier code style.
- [ ] **Step 5:** Commit `docs(accounting): capture the accounting wire conventions`.

### Task 2: Accounting permissions, module and navigation registry

**Files:**

- Create: `modules/accounting/accounting-module.ts`, `modules/accounting/accounting-permissions.ts`, `modules/accounting/accounting-navigation.ts`
- Test: `modules/accounting/accounting-permissions.test.ts`, `modules/accounting/accounting-navigation.test.ts`

**Interfaces:**

- Produces: `accountingWorkspace = { id: 'accounting', name: 'Accounting' } as const`; `ACCOUNTING_VIEW_CODES: readonly string[]` (the eight view codes: `gl_account.view`, `fiscal_period.view`, `journal.view`, `posting_rule.view`, `reconciliation.view`, `accounting_report.view`, `exchange_rate.view`, `fx_revaluation.view`); `ACCOUNTING_ANY_BRANCH_CODES` (`journal.view`, `accounting_report.view`); `holdsAccountingAccess(holder: PermissionHolder): boolean` (true when any view code satisfies `canAnywhere`); `accountingNavigationItems: readonly WorkspaceNavigationItem[]`.

- [ ] **Step 1: Write failing tests.** `holdsAccountingAccess` is false for no permissions and for a tenant-only non-accounting set; true for `gl_account.view` tenant-wide; true for `journal.view` held only through `branchPermissions`; true for a code in `permissions` only. The navigation test pins the slice-1 registry to exactly one item, `{ href: '/accounting', label: 'Overview' }` with no `requiresAny`, and asserts every item's href starts with `/accounting`.
- [ ] **Step 2:** Run `pnpm vitest run modules/accounting`; expected: FAIL (modules missing).
- [ ] **Step 3:** Implement the three files. Icons from `@mui/icons-material` (`AccountBalanceOutlined` for Overview). The registry carries a comment that each slice inserts its item with `requiresAny`, `tenantWide` for chart, fiscal and posting-rule reads, and `anyBranch` for journal and report reads (spec "Branch awareness").
- [ ] **Step 4:** Run `pnpm vitest run modules/accounting`; expected: PASS.
- [ ] **Step 5:** Commit `feat(accounting): add the accounting module registry and access check`.

### Task 3: Capabilities summary

**Files:**

- Create: `modules/accounting/accounting-capabilities.ts`
- Test: `modules/accounting/accounting-capabilities.test.ts`

**Interfaces:**

- Consumes: `PermissionHolder`, `canAnywhere`, `canTenantWide` from `auth/permissions.ts`.
- Produces: `type AccountingCapability = { id: string; label: string; detail: string }`; `accountingCapabilities(holder: PermissionHolder): AccountingCapability[]`, ordered, one entry per held group: _View the chart of accounts_, _Maintain the chart_ (any `gl_account.create/update/submit`), _Approve chart changes_ (`gl_account.approve`), _Run the fiscal calendar_ (`fiscal_period.open/close/reopen/lock`), _Prepare manual journals_ (`journal.create_manual`, `journal.submit`), _Approve journals_ (`journal.approve`), _Reverse journals_ (`journal.reverse`), _Read posted journals_ (`journal.view`), _Read reports_ (`accounting_report.view`). Labels are plain words; `detail` names the scope ("organisation-wide" or "at some branches only") from `canTenantWide`.

- [ ] **Step 1: Write failing tests.** One person holding preparer, approver and controller codes gets all three groups; an approver-only holder gets only approval entries; a branch-only `journal.view` holder gets _Read posted journals_ with detail "at some branches only"; no accounting codes gives `[]`.
- [ ] **Step 2:** Run `pnpm vitest run modules/accounting/accounting-capabilities.test.ts`; expected: FAIL.
- [ ] **Step 3:** Implement from one declarative table (group, codes, label), no per-group branching.
- [ ] **Step 4:** Run the same command; expected: PASS.
- [ ] **Step 5:** Commit `feat(accounting): summarise what a holder can do from permissions`.

### Task 4: Shell workspace selection and the Accounting switcher tile

**Files:**

- Create: `components/shell/workspace.ts`
- Modify: `components/shell/app-shell.tsx`, `components/shell/global-header.tsx`, `components/shell/app-switcher.tsx`, `app/(authenticated)/layout.tsx`
- Test: `components/shell/workspace.test.ts`; extend `app-shell.test.tsx`, `app-switcher.test.tsx`, `global-header.test.tsx`, `app/(authenticated)/layout.test.tsx`

**Interfaces:**

- Produces: `type WorkspaceId = ApplicationContextModule['id'] | 'accounting'`; `resolveWorkspace(pathname: string, contextModule: ApplicationContextModule): { id: WorkspaceId; name: string }` (`/accounting` and `/accounting/...` resolve to `accountingWorkspace`, everything else to the context module; `/accountingx` does not match). `AppShell` replaces the boolean `viewsBranches` with `heldAtAnyBranch: readonly string[]` (the `anyBranch` codes held anywhere, worked out server-side) and adds `viewsAccounting: boolean`. `AppSwitcher` and `GlobalHeader` take the resolved workspace for `currentModuleId`/`moduleName`.

- [ ] **Step 1: Write failing tests.** `resolveWorkspace` cases above; `AppShell` at `/accounting` shows the Accounting navigation and aria-label "Accounting", at `/admin` the Administration one; the switcher shows an Accounting tile only when `viewsAccounting`, selecting it calls `router.push('/accounting')` without opening the context dialog, and with Accounting current the Administration tile calls `router.push('/admin')`; the layout passes `heldAtAnyBranch` containing `branch.view`, `journal.view`, `accounting_report.view` only for codes `canAnywhere` reports, and `viewsAccounting` false in the platform context.
- [ ] **Step 2:** Run `pnpm vitest run components/shell "app/(authenticated)/layout.test.tsx"`; expected: new cases FAIL.
- [ ] **Step 3:** Implement. `NAVIGATION` gains `accounting: accountingNavigationItems`; `notifications` gains an `accounting` slot filled with `<TenantNotifications />` in the layout; the business-date chip stays tenant-only (it already is). Update existing callers of `viewsBranches` and its tests. Keep the "no inline function props from Server to Client" rule: the layout passes only strings, booleans and arrays.
- [ ] **Step 4:** Run the same command, then `pnpm check`; expected: PASS and clean.
- [ ] **Step 5:** Commit `feat(shell): add the Accounting workspace to navigation and the switcher`.

### Task 5: Accounting routes and overview page

**Files:**

- Create: `app/(authenticated)/accounting/layout.tsx`, `app/(authenticated)/accounting/page.tsx`, `modules/accounting/components/capabilities-card.tsx`
- Test: `app/(authenticated)/accounting/layout.test.tsx`, `app/(authenticated)/accounting/page.test.tsx`

**Interfaces:**

- Consumes: `holdsAccountingAccess`, `accountingCapabilities` (Tasks 2-3), `ForbiddenState`, `PageHeader`.
- Produces: the layout redirects a platform context to `/platform-admin` (same test as `admin/layout.test.tsx`) and renders `ForbiddenState` (title "No accounting access") when `holdsAccountingAccess` is false; the page has one `h1` "Accounting" and a "What you can do" card listing the capabilities, or an empty-state sentence when there are none.

- [ ] **Step 1: Write failing tests** for the three Review Focus cases 2 and 3 and for the page's capability list for a preparer+approver holder.
- [ ] **Step 2:** Run `pnpm vitest run "app/(authenticated)/accounting"`; expected: FAIL.
- [ ] **Step 3:** Implement as Server Components; `CapabilitiesCard` takes plain `{label, detail}[]` props.
- [ ] **Step 4:** Run the command; expected: PASS.
- [ ] **Step 5:** Commit `feat(accounting): add the Accounting workspace routes and overview`.

### Task 6: Exact money and wire-date helpers

**Files:**

- Create: `lib/accounting/money.ts`, `lib/accounting/wire-date.ts`
- Test: `lib/accounting/money.test.ts`, `lib/accounting/wire-date.test.ts`

**Interfaces:**

- Produces (`money.ts`): `compareAmounts(a: string, b: string): -1 | 0 | 1`; `sumAmounts(values: readonly string[]): string` (exact, scale = widest input scale, `'0'` for none); `isBalanced(debits: readonly string[], credits: readonly string[]): boolean`; `formatAmount(value: string, currencyCode: string, locale?: string): string` (via `Intl.NumberFormat` on the decimal string, never `Number`). All throw `RangeError` on input not matching `^-?\d+(\.\d+)?$`.
- Produces (`wire-date.ts`): `toWireDate(iso: string): string` (`2027-01-31` to `31-01-2027`); `fromWireDate(wire: string): string`; both throw `RangeError` on impossible dates (`31-02-2027`).

- [ ] **Step 1: Write failing tests** with the Review Focus case 5 values: `compareAmounts('10.5','10.50') === 0`; `sumAmounts(['9007199254740993.10','0.90']) === '9007199254740994.00'`; `isBalanced(['100.00','50.5'],['150.50'])` true; `-0.00` equals `0.00`; invalid strings throw; `formatAmount('1234.50','KES','en-KE')` contains `1,234.50`; date round trip and leap day `29-02-2028` accepted, `29-02-2027` rejected.
- [ ] **Step 2:** Run `pnpm vitest run lib/accounting`; expected: FAIL.
- [ ] **Step 3:** Implement with `BigInt` over scaled integers; no dependency.
- [ ] **Step 4:** Run the command; expected: PASS.
- [ ] **Step 5:** Commit `feat(accounting): add exact decimal and wire-date helpers`.

### Task 7: Cursor list kit

**Files:**

- Create: `lib/api/cursor-paging.ts`, `components/data-display/use-cursor-navigation.ts`, `components/data-display/cursor-pagination-bar.tsx`
- Modify: `AGENTS.md` (name `CursorPaginationBar` as the keyset equivalent in the pagination rule)
- Test: `lib/api/cursor-paging.test.ts`, `components/data-display/cursor-pagination-bar.test.tsx`

**Interfaces:**

- Produces (`cursor-paging.ts`): `TRAIL_MAX = 20`; `interface CursorState { cursor: string | null; trail: readonly string[]; size: number }`; `parseCursorPaging(params: URLSearchParams, defaultSize: number): CursorState & { malformed: boolean }` (`trail` is a JSON string array in the `trail` param; anything unparseable, non-string, or longer than `TRAIL_MAX` yields an empty trail with `malformed: true`); `advanceCursor(params: URLSearchParams, nextCursor: string): void` (pushes the current cursor, `''` standing for the first page, onto the trail; past `TRAIL_MAX` it drops the trail); `retreatCursor(params: URLSearchParams): void` (pops the trail; popping `''` or an empty trail returns to the first page by deleting `cursor` and `trail`); `resetCursor(params)`; `keysetPageSchema<T extends z.ZodType>(item: T)` parsing `{ items, next_cursor, page_size }` into `{ items, nextCursor: string | null, pageSize }`; `type CursorPage<T>`.
- Produces (components): `useCursorNavigation()` returning `{ next(nextCursor: string): void; previous(): void; setSize(size: number): void; first(): void }`, built on `useListNavigation()`; `CursorPaginationBar({ nextCursor, shown }: { nextCursor: string | null; shown: number })` reading `size` and `cursor` from the URL: a `nav` labelled "Pagination", Previous (disabled on the first page), Next (disabled when `nextCursor` is null), "Showing N", rows per page from `PAGE_SIZES`; changing size resets to the first page.

- [ ] **Step 1: Write failing tests.** Round trips: first, next, next, previous, previous returns to first with no `cursor`/`trail` in the URL; opaque cursors containing `,` `.` `=` `&` survive; a 21st advance drops the trail and Previous then goes to the first page; a hand-edited `trail=not-json` yields `malformed: true`. Bar: Next pushes `?cursor=<c>&trail=[""]`, other filters in the query are kept, Previous disabled on the first page, Next disabled without a cursor, size change removes `cursor` and `trail`.
- [ ] **Step 2:** Run `pnpm vitest run lib/api/cursor-paging.test.ts components/data-display/cursor-pagination-bar.test.tsx`; expected: FAIL.
- [ ] **Step 3:** Implement. The bar reuses `ListToolbar`'s pending indicator conventions and theme tokens, mirroring `TablePaginationBar`'s border styling. Pages that read a list show a one-line `Alert` ("That page is no longer available; showing the first page.") when `malformed` or when the backend refuses the cursor (contract §A, Task 1) and re-read with no cursor; the helper for that lives with the first consuming slice.
- [ ] **Step 4:** Run the command, then `pnpm check`; expected: PASS and clean.
- [ ] **Step 5:** Commit `feat(lists): add the cursor pagination kit for keyset lists`.

### Task 8: Fake-API scaffold and accounting scenario

**Files:**

- Create: `e2e/fake-api/keyset.mts`, `e2e/fake-api/routes/accounting.mts`, `e2e/fake-api-accounting.spec.ts`
- Modify: `e2e/fake-api/router.mts` or the route registry that lists route files (follow how `routes/settings.mts` is registered), `e2e/fake-api/scenarios.mts` (add scenario `accounting`)
- Test: `e2e/fake-api-accounting.spec.ts`

**Interfaces:**

- Produces: `keysetPage<T>(items: readonly T[], query: URLSearchParams, defaultSize?: number): { items: T[]; next_cursor: string | null; page_size: number }` with an opaque base64url cursor and a thrown problem for a malformed one using the `code` captured in Task 1; `routes/accounting.mts` exporting an empty `accountingRoutes: readonly Route[]` that slices 2-6 extend; scenario `accounting` giving the default tenant three extra members: `accountant` (`gl_account.view/create/update/submit`, `journal.view/create_manual/submit`), `approver` (`gl_account.view/approve`, `journal.view/approve`, `fiscal_period.view`), `controller` (`fiscal_period.view/open/close/reopen/lock`, `accounting_report.view`), plus one member holding all three sets; each with the matching `PERMISSION_VIEWS` pair, which `fake-api-roles.spec.ts` already pins.

- [ ] **Step 1: Write the failing spec.** Following `fake-api-settings.spec.ts`: with the `accounting` scenario each member's `/auth/me` permissions equal their set; `keysetPage` is exercised through a throwaway route registered only inside the spec's own run, if the harness allows one, otherwise through Task 7's e2e in slice 2 (state which in the spec header); the shell e2e below also lives here.
- [ ] **Step 2:** Add a shell e2e to the spec: signed in as the all-roles member, `/accounting` shows the h1 "Accounting", the three capability groups and the Accounting entry in the switcher; as a member with no accounting codes `/accounting` shows "No accounting access"; as the approver, only approval capabilities are listed; axe finds no serious or critical violations at 1280 and 375 px.
- [ ] **Step 3:** Run `pnpm build:e2e && pnpm test:e2e e2e/fake-api-accounting.spec.ts e2e/fake-api-roles.spec.ts e2e/shell.spec.ts`; expected: new cases FAIL before the scenario exists.
- [ ] **Step 4:** Implement the scaffold and scenario; keep route files erasable-TypeScript only.
- [ ] **Step 5:** Re-run the command from Step 3, then `pnpm check` and the full `pnpm test:e2e`; expected: all green.
- [ ] **Step 6:** Commit `test(accounting): add the accounting fake-API scaffold and shell e2e`.

### Task 9: Docs and branch finish

**Files:**

- Modify: `README.md`, `AGENTS.md`, `docs/superpowers/plans/2026-12-16-accounting-00-index.md`

- [ ] **Step 1:** README: add Accounting to the workspace list and the cursor kit to the list conventions; AGENTS.md: one rule line that Accounting is a route-level workspace selected by pathname (`components/shell/workspace.ts`) and that accounting reads follow contract §A.
- [ ] **Step 2:** Mark slice 1 done in the index with the PR link.
- [ ] **Step 3:** Run `pnpm check` and `pnpm test:e2e`; expected: both clean.
- [ ] **Step 4:** Commit `docs(accounting): document the Accounting workspace foundation`, push, and open the PR (draft, mirroring the repository's PR layout).

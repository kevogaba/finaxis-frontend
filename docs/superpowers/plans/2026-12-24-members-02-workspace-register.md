# Members 02: workspace and Register

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a holder of `member.view` opens a Members workspace and pages through the society's admitted members.

**Architecture:** a route-level workspace inside the tenant context, wired as Accounting is, whose landing page is the server-paginated Register. The list's state is in the URL.

**Tech stack:** Next.js 16 App Router, MUI v9, zod, Vitest, Playwright. Read `node_modules/next/dist/docs/` before writing a route.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("Workspace and routes", "Screens: Register"). Platform source at `647a9e9`: `MemberController.list`, `MemberQueryService.list`, `MemberApiDtos.kt`.

## Global constraints

- `member.view` is target-aware: gate with `canAnywhere(holder, 'member.view')`, never `canTenantWide`.
- The Register always sends one status, one of Active, Dormant, Suspended, Exiting, Exited; Active is the default. No status would list drafts.
- Page sizes come from `PAGE_SIZES`; the default is 20.
- No name, identity number or date of birth in a URL or a log line. Fake people are invented.
- One commit: `feat(members): open the members workspace with its register`.

## Review focus

- A URL naming `status=DRAFT`, or one it does not know, shows Active members, never drafts. Task 2.
- A `branch_id` in the URL that the reader may not view is refused by the platform (403). The page says so and keeps the toolbar, so the filter can be cleared. Task 4.
- A branch-scoped reader is told the list is only their branches, and its count is not called the society's. Tasks 2 and 4.
- A member type or status the app does not know yet (the platform adds one) shows in words, not an error page. Task 2.
- The Administration tile, used from Members, goes to `/admin` without a context dialog. Task 3.

### Task 1: the contract and the fake API

**Files:**

- Create: `docs/superpowers/specs/2026-12-24-members-api-contract.md` (Register section: route, parameters, response, refusals), `e2e/fake-api/routes/members.mts`, `e2e/fake-api-members.spec.ts`
- Modify: `e2e/fake-api/state.mts`, `e2e/fake-api/scenarios.mts`, `e2e/fake-api/server.mts`

**Produces:** `FakeMember { id, organisationId, memberNumber: string | null, memberType, status, homeBranchId, displayName, createdBy, rowVersion }` on `RunState.members?`; `memberRoutes: Route[]`; `MEMBER_IDS`; scenarios `members` (25 Active across two branches, one each of Dormant, Suspended, Exiting, Exited, and two drafts), `members-branch-scoped` (`member.view` at Head Office only), `members-empty`, `members-denied`.

- [ ] **Step 1: failing spec** in `e2e/fake-api-members.spec.ts`: `GET /members?status=ACTIVE` gives `page.total_items` 25, ordered by lower-cased name; `status=NOPE` is 400 `invalid_parameter`; the branch-scoped reader gets only Head Office rows, and a 403 `forbidden` for a `branch_id` outside its branches, an unknown one included, while a tenant-wide reader gets an empty page for an unknown one; `members-denied` is 403 `forbidden`. A row has exactly the keys `id, member_number, member_type, status, home_branch_id, display_name, row_version`.
- [ ] **Step 2:** run `pnpm test:e2e e2e/fake-api-members.spec.ts --trace off`. Expected: FAIL, 404.
- [ ] **Step 3:** implement with `requireContext`, `requireTenantContext`, `branchVisibility(access, 'member.view')`, `canSee` and `pageOf`. Mirror `MemberQueryService.list`; where this plan and the platform differ, the platform wins and the contract says so.
- [ ] **Step 4:** run it again. Expected: PASS.

### Task 2: the module

**Files:**

- Create, each with its test: `modules/members/members-permissions.ts`, `modules/members/register/member-contract.ts`, `member-query.ts`, `member-rules.ts`; and `modules/members/members-module.ts`, `modules/members/register/member-service.ts`
- Modify: `components/data-display/status-chip.tsx` and its tests in `status-chip.test.tsx`

**Produces:**

```ts
export const membersWorkspace = { id: 'members', name: 'Members' } as const;
export const MEMBERS_ANY_BRANCH_CODES: readonly string[]; // ['member.view']
export function holdsMembersAccess(holder: PermissionHolder): boolean;

export interface MemberSummary {
  id: string;
  memberNumber: string | null;
  memberType: string;
  status: string;
  homeBranchId: string;
  displayName: string;
  rowVersion: number;
}
export const memberSummarySchema: z.ZodType<MemberSummary>;
export const REGISTER_STATUSES = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING', 'EXITED'] as const;

export interface RegisterQuery {
  status: RegisterStatus;
  branchId?: string;
  page: number;
  size: number;
}
export function parseRegisterQuery(params: URLSearchParams): RegisterQuery;
export function registerApiPath(query: RegisterQuery): string;

export const memberTypeLabel: (type: string) => string; // INDIVIDUAL Individual, JOINT Joint, GROUP Group, CORPORATE Corporate (the by-laws page's word)
export function registerCountLabel(total: number, scoped: boolean): string;
export const SCOPED_MEMBERS_NOTE = 'Only members of branches you can view are shown.';
export function listMembers(query: RegisterQuery): Promise<Page<MemberSummary>>;
```

- [ ] **Step 1: failing tests**, with these assertions:

```ts
expect(parseRegisterQuery(new URLSearchParams(''))).toEqual({
  status: 'ACTIVE',
  page: 0,
  size: 20,
});
expect(parseRegisterQuery(new URLSearchParams('status=DRAFT')).status).toBe('ACTIVE');
expect(parseRegisterQuery(new URLSearchParams('branch_id=nope')).branchId).toBeUndefined();
expect(registerApiPath({ status: 'EXITED', page: 1, size: 20 })).toBe(
  '/api/v1/members?status=EXITED&page=1&size=20',
);
expect(memberTypeLabel('CORPORATE')).toBe('Corporate');
expect(memberTypeLabel('TRUST_FUND')).toBe('Trust fund');
expect(registerCountLabel(1, false)).toBe('1 member');
expect(registerCountLabel(3, true)).toBe('3 members you can view');
expect(statusTone('UNDER_REVIEW')).toBe('warning');
expect(statusTone('WITHDRAWN')).toBe('default');
```

The contract test parses a snake_case row and rejects one without `home_branch_id`; an unknown `member_type` parses. The access test: `member.view` held at one branch only is access, and no member code is not.

- [ ] **Step 2:** run them. Expected: FAIL, modules not found.
- [ ] **Step 3:** implement. Add tones: `SUBMITTED`, `UNDER_REVIEW`, `DORMANT`, `EXITING` warning; `EXITED`, `WITHDRAWN` default. `memberTypeLabel` falls back to `humanizeEnum`.
- [ ] **Step 4:** run them. Expected: PASS.

### Task 3: the workspace

**Files:**

- Create: `modules/members/members-navigation.ts` (+ test), `app/(authenticated)/members/layout.tsx` (+ test), `app/(authenticated)/members/loading.tsx`
- Modify, each with its existing test: `components/shell/workspace.ts`, `app-shell.tsx`, `app-switcher.tsx`, `global-header.tsx`, `app-loading.tsx`, `app/(authenticated)/layout.tsx`, `auth/context-destination.ts`, `proxy.ts`

**Consumes:** Task 2's `membersWorkspace`, `MEMBERS_ANY_BRANCH_CODES`, `holdsMembersAccess`.

**Produces:** `membersNavigationItems` (one item now: `{ href: '/members', label: 'Register', requiresAny: ['member.view'], anyBranch: true }`), and the shell prop `viewsMembers?: boolean`, passed as `viewsAccounting` is.

- [ ] **Step 1: failing tests**, beside the accounting ones: `resolveWorkspace('/members/x', administrationModule)` is Members and `/membersx` is Administration; `safeContextDestination('/members/find')` is kept; the proxy sends a session-less `/members` to login; the switcher shows a "Members" tile ("The society's register") only with `viewsMembers`; from Members, Administration pushes `/admin` and opens no context dialog; the members layout redirects a platform context to `/platform-admin`, shows "No members access" without the code, and renders for a branch-only holder; `AppLoading` on `/members` shows the list shape.
- [ ] **Step 2:** run them. Expected: FAIL.
- [ ] **Step 3:** implement. In the switcher, replace the two accounting-only branches with one helper, `openTenantWorkspace(id, href)`, used by Administration, Accounting and Members: it navigates between tenant workspaces and opens the context dialog only from the platform one. Give Members the tenant notifications, as Accounting has. Add the members codes to `heldAtAnyBranch`.
- [ ] **Step 4:** run them. Expected: PASS.

### Task 4: the Register page

**Files:**

- Create: `app/(authenticated)/members/page.tsx`, `modules/members/register/components/member-directory-table.tsx`, `e2e/members-register.spec.ts`
- Move: `calendarBranchOptions` and `withAppliedBranch` from `modules/administration/business-calendar/business-calendar-rules.ts` to `lib/api/branch-options.ts`, taking the view code as a parameter, with their tests:

```ts
export function viewableBranchOptions(
  holder: PermissionHolder,
  viewCode: string,
  index: ReadonlyMap<string, BranchIndexEntry>,
): { value: string; label: string }[];
```

- [ ] **Step 1: failing browser spec.** With `members`: the `h1` is "Register", the table "Members" has 20 rows and the bar says 25; the second page has 5; choosing Dormant shows one row; no draft's name is anywhere in main; choosing a branch narrows the rows and puts `branch_id` in the URL. With `members-branch-scoped`: the note shows and the count reads "you can view". With `members-empty`: "No members". With `members-denied`: "No members access". A `branch_id` of another branch shows "You don't have access to this branch's members." with the Branch filter still there. Axe passes in every `A11Y_CASES` case, and nothing scrolls sideways at 375 px.
- [ ] **Step 2:** run it. Expected: FAIL.
- [ ] **Step 3:** build the page in the shape of `app/(authenticated)/admin/branches/page.tsx`: columns Name, Member number, Type, Branch, Status; a Status select with no "all" choice and a Branch select. A name is plain text until chunk 3 gives it a record to open. A `branch_id` missing from the options is added by `withAppliedBranch`. A missing member number reads "Not issued".
- [ ] **Step 4:** run it, and the business calendar's unit and browser specs. Expected: PASS.

### Task 5: ship

- [ ] README: the route map, the module map and the workspace paragraph. AGENTS.md: a Members line beside Accounting's (route-level workspace, `member.view` target-aware) and the Register's Branch filter in the twelfth named exception.
- [ ] Run `pnpm check`, then `pnpm test:e2e --trace off`. Expected: both clean.
- [ ] Take screenshots of the Register (desktop, 375 px, branch-scoped) for `pr-screenshots`, commit, push `claude/tender-fermi-7sq0ek-02-register`, and open the draft pull request against chunk 1's branch.

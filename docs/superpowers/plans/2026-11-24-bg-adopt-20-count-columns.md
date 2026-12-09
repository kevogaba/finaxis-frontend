# bg-adopt 20 — Count columns for roles, branches and institutions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking. Read the [index](./2026-11-24-bg-adopt-00-index.md) first:
> its Global Constraints apply here.

**Goal:** The roles, branches and institutions directories show the counts the platform now puts on
list items (BG-15). A count the caller isn't allowed to see shows "—" with a tooltip.

**Architecture:**

- **Contracts:** three summary contracts gain nullable count fields.
- **Cell:** a shared, client-safe `CountCell` renders a number, or "—" plus a tooltip for `null`.
- **Tables:** three tables gain columns. `branch-directory-table.tsx` is shared by
  `/admin/branches`, the approval queue's Branch activation tab and the institution record's
  Branches tab. The queue
  tab hides the People column (`showCounts` prop) because pending branches have no users.

**Spec:** [§8 entry 20](../specs/2026-11-24-backend-gap-adoption-design.md#20--count-columns)
· designs `#d-counts` · register BG-15.

## Wire facts (platform `6a8ea28`)

- **Role summary**
  - `permission_count: number` counts every grant, whatever the permission's status.
  - `active_user_count: number | null` counts distinct users with an ACTIVE assignment. It is
    `null` unless the caller holds `role_assignment.view` tenant-wide.
- **Branch summary:** `active_user_count: number | null` counts distinct users. It is `null`
  unless `branch_assignment.view` covers that branch.
- **Platform tenant summary**
  - `active_branch_count: number | null` is `null` without `branch.view`.
  - `active_user_count: number | null` counts ACTIVE memberships; `null` without `user.view`.
  - For a platform caller both are judged in the platform organisation.
- **No counts:** detail responses carry no counts, and lists can't sort by a count.

## Tasks

### Task 1: Contracts and the cell

- **Contracts:** `role-contract.ts` (`permissionCount`, `activeUserCount`), `branch-contract.ts`
  (`activeUserCount`) and `tenant-contract.ts` (`activeBranchCount`, `activeUserCount`).
- **`CountCell`** (`components/data-display/count-cell.tsx`):
  `{ value: number | null; deniedLabel: string }`. It renders tabular numerals, or "—" with an MUI
  `Tooltip` whose title is `deniedLabel`.
- **Tests:** contract and cell tests; the cell is accessible (tooltip text exposed as the "—"'s
  accessible name).

### Task 2: Columns

- **Roles:** Permissions (`permissionCount`), and People (`activeUserCount`; denied label "Needs
  permission to view role assignments").
- **Branches:** People (denied label "Needs permission to view this branch's assignments").
- **Institutions:** Active branches and Active members (denied labels name `branch.view` and
  `user.view` in words).
- **Layout:** columns right-aligned. Below `md`, the count columns hide, as other secondary columns
  do in these tables; follow their existing responsive pattern.
- **Tests:** table tests; e2e column checks at desktop and 375 px (Review Focus 5).

### Task 3: Fake API

- **Counts:** role `summaryWire` (`routes/roles.mts`), `branchPage` (`routes/tenant-reads.mts`) and
  tenant `summary()` (`routes/platform-tenants.mts`) carry the counts, with the null rules above.
- **Specs:** the matching `fake-api-*.spec.ts`.

### Task 4: Gates, docs, commit

- [x] Run `pnpm check` and the full e2e suite: green.
- [x] Register: BG-15 → **Closed** (frontend #NN), keeping Still open.
- [x] Contract: the count fields.
- [x] Commit `feat(directories): count columns for roles, branches and institutions`.

## As built

Built on 2026-12-09 from `main` `d7e3df1`, against platform `f04d3b3`, re-checked at `5f7daa3`
(M4's route code is unchanged since `6a8ea28`; the permission catalogue gained V41 and V45). Differences from the plan above:

- **Roles People label.** "Needs permission to view role assignments across the institution"
  (final review M-9): the platform withholds the count unless `role_assignment.view` is held
  tenant-wide, so a branch-scoped holder isn't told they lack the view.
- **Denied labels.** The plan left the institution labels "in words"; they read "Needs permission
  to view branches" (Active branches) and "Needs permission to view users" (Active members). The
  role and branch labels are the plan's.
- **Layout.** The count columns are not hidden below `md`: no table in these directories hides a
  column, they scroll inside their own container at 375 px (each table's region is
  keyboard-focusable). Each table's `minWidth` grew to fit the new columns (roles 800, branches 860,
  institutions 940); the page never scrolls horizontally.
- **Cell.** `CountCell` is a `'use client'` file taking only primitives: MUI's `Tooltip` clones its
  child, and a Server Component's pre-built element reached it as a lazy wrapper (one row in six
  lost its accessible name in the e2e build; the a11y gate caught it). It renders only the number
  or the dash, and the table wraps it in a right-aligned `TableCell`. The dash is `role="img"`,
  focusable, named by `deniedLabel` (MUI's tooltip sets the `aria-label`). `deniedLabel` is
  optional: the role directory's Permissions count is never `null`, so that cell passes none
  (review fix; it first passed a label that could never show).
- **Keyboard regions.** The roles and institutions tables' containers are `tabIndex={0}`
  `role="region"` regions named "Roles table" and "Institutions table", as the branch table's is
  (review fix), so a keyboard user can scroll to the count columns at 375 px.
- **People column order.** Branches: Status, People, Created. Institutions: Lifecycle, Active
  branches, Active members, Created (UTC). Roles: Status, Permissions, People.
- **Queue tab.** `showCounts={false}` leaves People out of the approval queue's Branch activation
  tab; the branch directory and the institution record's Branches tab show it.
- **Fake API.** Beyond the plan's three summaries, the platform's null rules are mirrored:
  - a role's `active_user_count` only for a tenant-wide `role_assignment.view`;
  - a branch's where `branch_assignment.view` covers it (the platform organisation's, for a
    platform caller; the institution record's Branches tab uses the same route);
  - an institution's two counts only for a tenant-wide `branch.view` / `user.view` in the platform
    organisation.
  - Details carry no counts.
  - Two new scenarios: `platform-records-no-user-view` withholds the member count, and
    `branches-assignment-view-scoped` holds `branch_assignment.view` at Head Office only.
- **Two permissions folded in** (platform V41 `fiscal_period.lock`, V45 `accounting_draft.cancel`;
  register item 15): `auth/permission-views.ts` gained both pairs (`fiscal_period.view`;
  `gl_account.view` and `journal.view`), so the role grant drawer never sends either without its
  views. The fake catalogue gained both codes (88 codes, 87 `ACTIVE`; appended, so existing
  ids don't move), and `e2e/fake-api-roles.spec.ts` pins the new totals and the map.

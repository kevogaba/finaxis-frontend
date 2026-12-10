# bg-adopt 21 — A cross-institution user directory and profile edit — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking. Read the [index](./2026-11-24-bg-adopt-00-index.md) first:
> its Global Constraints apply here.

**Goal:** "Platform users" becomes **Users**: everyone with an account across all institutions
(BG-10, decision Q5). A user's account record lists their institutions, shows phone and last
sign-in, and lets a platform administrator edit the display name and phone (BG-17, platform part).

**Architecture:**

- **Contract:** a new `modules/platform-administration/users/global-user-contract.ts`.
- **Directory:** `app/(authenticated)/platform-admin/users/page.tsx` reads `GET /platform/users`.
- **Account record:** `platform-admin/users/[userId]/page.tsx` reads `GET /platform/users/{id}` and
  renders a variant of `AccountRecord`.
- **Unchanged:** the institution-scoped member record
  (`platform-admin/tenants/[tenantId]/users/[userId]`) and the overview's operator count, which
  stays on the platform organisation's members.

**Spec:** [§8 entry 21](../specs/2026-11-24-backend-gap-adoption-design.md#21--cross-institution-users-q5)
· designs `#d-platform-users` · register BG-10, BG-17.

## Wire facts (platform `6a8ea28`)

- **`GET /platform/users`** (`user.view` in the platform organisation)
  - Filters: `q` (name, username, email), `user_status`, `organisation_id` (accounts with any
    membership there).
  - Sort: `sort_by` ∈ `createdAt`, `username`, `displayName`, `email`, `userStatus`; size at
    most 100.
  - Items: `id`, `username`, `email`, `display_name`, `user_status`, `created_at`,
    `membership_count`.
- **`GET /platform/users/{user_id}`** adds:
  - `memberships[]` (at most 100, newest first): `membership_id`, `organisation_id`, `tenant_code`,
    `organisation_name`, `membership_status`, `membership_type`, `created_at`. The platform
    organisation's own membership is included.
  - `phone_e164: string | null` and `last_login_at: string | null`.
  - Unknown id: 404.
- **`PATCH /platform/users/{user_id}`** (`user.update` + `user.view`)
  - Body: `{ display_name?: string (2–100, trimmed), phone_e164?: string (E.164) }`.
  - `null` is treated as absent, so the phone can't be cleared.
  - 422: an empty body, or a DEACTIVATED or ARCHIVED account.
  - Answers the detail.
- **Account lifecycle:** the suspend, reactivate and deactivate routes are unchanged (PR 03 named
  `self_account_change`).

## Tasks

### Task 1: Contract, service, directory

- **Contract and service:** `listGlobalUsers(query)` and `getGlobalUser(id)` in
  `institution-user-service.ts`, or a new `global-user-service.ts`.
- **Directory page:**
  - Title "Users"; description "Everyone with an account, across all institutions."
  - Filters: search, user status, and institution. The institution select is one page of 100
    institutions, including the platform organisation (`include_platform=true`), by name.
  - Sort and URL state through `useListNavigation`.
  - Columns: User, Email, Account (status), Institutions (`membership_count`), Created.
  - Rows link to `/platform-admin/users/{id}`.
- **Navigation:** `platform-administration-navigation.ts` relabels "Platform users" as "Users".
- **Copy:** `account-rules.ts` `PLATFORM_USERS_DESCRIPTION`.
- **Tests:** page tests and e2e (search across institutions; filter by institution).

### Task 2: Account record

- **Facts:** Display name, Username, Email, Account status, Phone (or "—") and Last sign-in (or
  "Never").
- **Institutions:** a section table with Institution (name · code), Type, Status and Since.
  - Each row links to `/platform-admin/tenants/{organisationId}/users/{userId}`. The platform
    organisation's row links to the same record.
  - A "Shows up to 100 memberships." caption when 100 are returned.
- **Kept:** the lifecycle actions (suspend, reactivate, deactivate; self guards).
- **Edit profile** (`withViews(['user.update'])`; not for DEACTIVATED or ARCHIVED)
  - Fields: Display name (2–100) and Phone (E.164, helper "International format, for example
    +254712345678. A phone can be changed but not removed.").
  - The action sends only changed fields; a blank phone isn't sent.
  - 422 copy: "This account can't be edited in its current state, or nothing changed."
- **Deleted:** the old single-membership facts ("Membership in the platform organisation").
- **Tests:** RTL, action tests (changed fields only; key reuse), and e2e (edit a profile; open an
  institution membership).

### Task 3: Fake API

- **`routes/platform-records.mts`:** `GET /platform/users`, `GET /platform/users/:id` and
  `PATCH /platform/users/:id`, with the rules above.
- **State:** `FakeUser` gains `createdAt`, `phoneE164` and `lastLoginAt`.
- **Specs:** `e2e/fake-api-platform-records.spec.ts`.

### Task 4: Gates, docs, commit

- [x] Run `pnpm check` and the full e2e suite: green.
- [x] Register:
  - BG-10 → **Closed** (frontend #NN).
  - BG-17 → **Adopted** (frontend #NN, with PR 19), keeping Still open (no MFA, no self-service
    edit).
- [x] Contract: the three routes.
- [x] Commit `feat(platform): a cross-institution user directory and profile edit`.

## As built

Built on 2026-12-09 from entry 20, against platform `5f7daa3` (the users routes are identical to
`6a8ea28`). Differences from the plan above:

- **Platform checks beyond the plan's wire facts** (read from `PlatformUserDirectoryController`,
  `PlatformUserProfileController`, `GlobalUserQueryService` and `ProfileUpdateService`):
  - The PATCH body decodes and validates before any gate: a name under 2 or over 100 characters as
    sent, or a phone that isn't E.164, is 400 `validation_failed` naming `display_name` or
    `phone_e164`. Then the route's `user.update` gate (403, naming nothing), then the service's
    `user.update` + `user.view` (403 naming the code). Only after those is an empty body, or a name
    under 2 characters once trimmed (a blank one), a 422. The action's own zod mirrors both bounds,
    so the 400 isn't reached from the form.
  - `last_login_at` is recorded only while the account is ACTIVE or INVITED, so a suspended account
    can show an old one.
  - `q` is passed to SQL `LIKE`, so `%` and `_` in it are wildcards; the fake mirrors that.
  - A `sort_dir` applies only with a `sort_by`; the default stays newest first.
- **Platform organisation's row.** The plan sent every Institutions row to
  `/platform-admin/tenants/{organisationId}/users/{userId}`, but that route is not-found for the
  platform organisation (BG-29), and a link to the page you are on is no link. Its row names the
  organisation as plain text (`isPlatformOrganisation`). The "Shows the newest N of M memberships."
  note appears only when `membership_count` exceeds the memberships listed, so exactly 100 shown
  has none.
- **`GlobalAccountRecord`.** The record is a new server component, not a variant flag on
  `AccountRecord`: the two share only the hero's lifecycle actions. `AccountRecord` is now the
  institution user's record alone (its `scope` prop and the platform note's variant are gone from
  it; `accountScopeNote('platform')` is the global record's note). Edit profile sits in the
  Account card's header (`SectionCard` actions), beside the facts it changes, not in the hero.
- **Facts.** Display name, Username, Email, Account, Phone ("—"), Last sign-in ("Never"), Created
  and User ID. Times read in UTC (`07 Sep 2026, 10:28 UTC`).
- **Edit profile form.** Two fields, so `ReasonDialog` with `reason="none"` (`useActionState` and
  native constraints, as Edit membership), not React Hook Form. The phone opens on the current
  phone; a blank one is never sent; saved as it opened, the action sends nothing and says "Change
  the name or phone first." (a frontend-only code, as `MEMBERSHIP_UNCHANGED_CODE`). The 422
  (`invalid_operation`) reads the plan's copy. The audit vocabulary is unchanged: the platform
  writes `user.update` in its own log, which the platform workspace can't read (BG-06).
- **Directory.** Columns User (name and username), Email, Account, Institutions (right-aligned,
  not sortable) and Created (UTC), each sortable header a server-built link, as the
  institutions directory. The Institution filter is one page of 100 institutions by name with
  `include_platform=true` and says so when there are more. It needs `tenant.view`, which a
  `user.view` holder may lack, and the platform audits every refusal as a HIGH denial. So the page
  reads it only for a holder of `tenant.view` tenant-wide and shows no filter without it, nor
  sends an `organisationId` from the URL (it is dropped); an upper-case one redirects to its
  lower-case form, as the toolbar compares options with the URL's spelling; for a
  holder whose read fails it says "The Institution filter couldn't be loaded." with the
  reference, and the directory still renders.
  An institution in the URL that the page doesn't list stays selectable as "Selected institution".
  `AGENTS.md` names this picker as a tenth bounded exception.
- **Removed.** `getPlatformUser` and `listPlatformUsers`.
- **Overview tile (changed, not "unchanged").** The Platform operators tile linked to
  `?userStatus=ACTIVE&membershipStatus=ACTIVE`, which the directory no longer parses, so the link
  listed every active account. The tile now counts the directory's own filter (`GET /platform/users`,
  `user_status=ACTIVE`, `organisation_id=<platform>`, `size=1`) and its caption reads "Active
  accounts with a platform membership" (`organisation_id` matches any membership status). It
  links to
  `?userStatus=ACTIVE&organisationId=<platform>` only with `tenant.view` tenant-wide, as the
  directory drops that filter without it; without it, no link.
- **Institution user record.** It reads the institution only with `tenant.view` tenant-wide, else
  uses its fallback eyebrow and membership label and leads Back to the account ("Back to account");
  `AccountRecord` gains a "View account" link. The account record's Institutions rows are links only
  with `tenant.view` tenant-wide (else text), so no click makes a refused read.
- **Count column.** Institutions renders through `CountCell`, as entry 20's columns.
- **Fake API.** `FakeUser`'s three fields are optional (absent: the earliest membership's
  creation time, no phone, never signed in), so no other scenario changed. The platform-records
  scenario gives Esi a phone and last sign-in and Peter a last sign-in, grants `user.update`, and
  adds a revoked Nyokabi membership at the institution with a 100-character name (the 375 px
  check). The fake writes no audit row for the edit (BG-06, as for the platform's other account
  actions).
- **Specs.** The fake API's cases are in `e2e/fake-api-platform-users.spec.ts` and the UI's in
  `e2e/platform-users.spec.ts` (new files, not `e2e/fake-api-platform-records.spec.ts`, which entry
  20 also changed); `e2e/platform-records.spec.ts` reads "Users" and adds the account record and
  the Edit profile dialog to its accessibility matrix.
- **Not adopted:** a `membership_status` filter (the platform has none) and a member number on the
  directory (its rows carry none).

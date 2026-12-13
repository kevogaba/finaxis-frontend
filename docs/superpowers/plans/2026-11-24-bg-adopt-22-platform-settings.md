# bg-adopt 22 — An institution Settings tab for audit retention — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking. Read the [index](./2026-11-24-bg-adopt-00-index.md) first:
> its Global Constraints apply here.

**Goal:** Platform administrators manage an institution's platform-only settings (today only
`audit_retention_days`) from a Settings tab on its record (BG-12, platform part). No tenant
membership is needed.

**Architecture:**

- **Tab:** a new `(record)/settings/page.tsx` under
  `app/(authenticated)/platform-admin/tenants/[tenantId]/`, registered in `(record)/layout.tsx`.
- **Reuse:** the PR 07 settings components where they fit, in a platform variant (one group,
  "Audit").
- **Server Actions:** `updatePlatformSetting` and `resetPlatformSetting`, in
  `modules/platform-administration/tenants/`.

**Spec:** [§8 entry 22](../specs/2026-11-24-backend-gap-adoption-design.md#22--institution-settings-tab)
· designs `#d-retention` · register BG-12.

## Wire facts (platform `6a8ea28`)

- **Routes**, all with class-level `tenant_setting.manage_platform` in the platform organisation:
  - `GET /platform/tenants/{tenant_id}/settings` (paged; platform-only keys only);
  - `GET`, `PUT` (`{ value, reason? }`) and `DELETE` on `/settings/{key}`.
- **Values:** raw, not masked. `is_default` is true when unset.
- **Refusals**
  - An unknown tenant is 404.
  - A key that isn't platform-only is 422.
  - `PUT` or `DELETE` on a non-ACTIVE tenant is 409.
  - The platform organisation's own id is 409 `lifecycle.platform_organisation_protected`.
  - Retention must be 2555–36500 (422 otherwise).
- **Audit:** writes are idempotent at platform scope and audited as `settings.update`.

## Tasks

### Task 1: Service, actions, tab

- **Service:** `listPlatformSettings(tenantId)`, using the PR 07 settings contract item schema.
- **Actions:** `updatePlatformSetting` (value 2555–36500, an optional reason) and
  `resetPlatformSetting`. They explain:
  - 409: "Settings can be changed only for an active institution."
  - 422: "Enter 2555 to 36500 days."
- **Tab:** "Settings", shown only with `tenant_setting.manage_platform`.
  - The card "Audit" shows "Audit retention (days)": the value, or "Not set".
  - Description: "Routine records older than this are deleted, never sooner than 2555 days (7
    years). Runs only where the platform has turned it on."
  - Edit (dialog with Days and an optional Reason) and Reset to default (when `!isDefault`).
- **Tests:** action tests (bounds, key reuse), page tests, and e2e (set retention to 3000, then
  reset).

### Task 2: Fake API

- **`routes/settings.mts`** or `platform-tenants.mts`: the platform settings routes with the rules
  above.
- **Scenarios:** `PLATFORM_ADMIN_PERMISSIONS` gains `tenant_setting.manage_platform`.
- **Specs:** the matching fake spec.

### Task 3: Gates, docs, commit

- [ ] Run `pnpm check` and the full e2e suite: green.
- [ ] Register: BG-12 → **Closed** (frontend #NN), keeping Still open (jobs off by default; tenant
      read needs the platform permission).
- [ ] Contract: the platform settings routes.
- [ ] Commit `feat(platform): an institution Settings tab for audit retention`.

## As built

Built against platform `5f7daa3` (route code identical to `6a8ea28`; the catalogue has one more
key). Differences from the plan, and what the platform said:

- **Platform wins, confirmed.** The routes, refusals, bounds (2555 to 36500) and audit match the
  wire facts above. Reasons are optional on both `PUT` and `DELETE` and are not length-checked by
  the platform; the UI keeps the project's 500-character bound.
- **Order of checks** (`TenantSettingsService`): the class-level `@PreAuthorize` and a named
  `tenant_setting.manage_platform` check first; the platform organisation's own id is 409
  `lifecycle.platform_organisation_protected` before the tenant lookup; an unknown tenant is 404;
  a non-ACTIVE tenant is 409 `conflict` (writes only; reads work on any tenant); then the key (422,
  unknown or not platform-only) and the value (422). The fake mirrors that order, with the body
  bound and validated (400) before the gate on `PUT` and `DELETE`, and the page bounds (400)
  checked before the tenant is looked up, as on the platform.
- **Reuse.** `settingSchema`/`settingsPageSchema` parse the list; `SettingRow` (exported from
  `settings-catalogue.tsx`) lays the row out. The tenant `SettingActions` was not reused: its
  actions, dialogs and fields are tenant-specific, so `PlatformSettingActions` is a small client
  component over `ReasonDialog` (Days field, optional Reason, Reset to default). It restores focus
  to Edit after a successful Reset (the tenant `SettingActions`' I3 pattern).
- **Actions** (`platform-setting-actions.ts`): `updatePlatformSetting` and `resetPlatformSetting`.
  Both forward the dialog's minted idempotency key. A 409 `conflict` reads "Settings can be changed
  only for an active institution."; a 422 reads "Enter 2555 to 36500 days." on the Days field. The
  institution id goes through `isInstitutionId` (BG-29).
- **Tab.** Registered after Users in `(record)/layout.tsx`, only with
  `tenant_setting.manage_platform` (a CONTEXT code, so no view is paired). A direct visit without it
  gets `ForbiddenState` and no backend call. For a non-ACTIVE institution the value is shown, the
  actions are not, and the note says why. An unset value shows "Not set".
- **Description copy** is the plan's, not the platform's longer catalogue text.
- **AGENTS.md:** the tab is added to the settings catalogue's named exception (a bounded read).

### The period-close switch (register item 16, added to this entry)

- **Platform facts.** `require_maker_checker_for_period_close` (platform #379, #416): `BOOLEAN`,
  Approvals group, default `"false"`, not platform-only, in `makerCheckerKeys` (organisation lock,
  audited `HIGH`). `MakerCheckerPolicy.requiredForPeriodClose` is on only for the stored literal
  `true`; the other two are on unless the stored value is `false`.
- **Frontend.** The key joins `EDITABLE_KEYS` and `MAKER_CHECKER_KEYS`. `switchChecked(setting)`
  decides the checked state by polarity (the unset default reads Off). The switch copy is in
  `switchChange`.
- **Reason rule (finding).** The platform asks for no reason in either direction: `reason` is
  optional on `PUT` and `DELETE` and only recorded in the audit row. So the rule is the frontend's:
  a reason of 3 to 500 characters when turning it **off** (it removes the second person, as turning
  off the other switches removes a control), optional when turning it on. The platform accepts any
  reason, so nothing is refused that the platform would accept.
- **Reset is turning it off.** The catalogue default is `"false"`, so Reset to default always leaves
  the switch off. `resetTurnsOff(key)` derives that from the key's default (a maker-checker key
  whose default is off), so Reset needs the same reason, the dialog says it turns the control off,
  and the action refuses a missing reason. The two default-on switches' Reset is unchanged.
- **Gate style.** `canManagePlatformSettings` reads the effective set (`can`), not `canTenantWide`
  on `permissionHolder(profile)` as entry 21 does. The platform organisation has no branches (V2
  seeds none), so no branch-scope grant of `tenant_setting.manage_platform` can exist and a held
  code is always held tenant-wide; the rule's comment says so.
- **Guard test.** The Settings tab is in `records-id-guard.test.tsx`'s route table.
- **Fake API.** The key is in the tenant catalogue (platform label and description verbatim), in
  the HIGH-audit set and in the initial-settings keys. Nothing in the fake reads it yet: the
  period-close request itself is not adopted.

### Platform-organisation audit row (carried to entry 25)

Entry 21's `PATCH /platform/users/{id}` writes a `user.update` row in the platform organisation's
own log, which the fake does not write. Entry 25 adds it; plan 25's note says so.

# Institution data keys Implementation Plan

**Goal:** Platform staff see an institution's data key versions and rotate the key.

**Spec:** platform `docs/api/foundation-api.md`, "Tenant Data Keys (Platform)"; `docs/operations/tenant-data-keys.md`.

## Global Constraints

- View `tenant_data_key.view`, rotate `tenant_data_key.rotate` with the view (add the pair to `auth/permission-views.ts`), platform organisation, tenant-wide.
- No destroy and no key-encryption-key re-wrap UI (irreversible; owner decision). No key material exists on any response; show none.
- Server-paginated list, newest first, zero-based. Rotate: a confirm dialog with a required reason (1-500, UTF-16 length, not blank), idempotency key minted when the dialog opens, `contextOrganisationId`.
- Safe copy for `data_keys.no_active_key`, `data_keys.tenant_not_eligible`, `data_keys.unavailable`, `lifecycle.platform_organisation_protected` (check what exists).
- One commit: `feat(platform): show and rotate institution data keys`.

## Task 1: tab, list, rotate

- A "Data keys" tab on the institution record (only for holders of the view; not for the platform organisation), following the record's other tabs (see "Regulatory pack").
- Table: version, status (Active, Decrypt only, Destroyed), algorithm, key-encryption key reference, activated, retired, destroyed (times in UTC), items still encrypted under it.
- "Rotate key" only for holders of rotate, and only when an active version exists; otherwise say why. The dialog says what rotation does (new version; old one only decrypts; stored values are re-encrypted in the background). Success names the new and previous version.
- Fake API: the list and rotate routes with the platform's check order and codes, per-run state, fixed timestamps.
- Unit, component, fake-API and e2e tests with axe (scoped queries; wait for enabled before re-clicking), README.

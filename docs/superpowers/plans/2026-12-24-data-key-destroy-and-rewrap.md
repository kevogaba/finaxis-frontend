# Destroy and Re-wrap Data Keys Implementation Plan

**Goal:** Platform staff destroy a retired data key version and re-wrap keys under the current key-encryption key
without calling the API by hand.

**Spec:** platform `docs/operations/tenant-data-keys.md` ("KEK rotation", "DEK rotation"), `PlatformTenantDataKeyController`
at `c76c7b2`. The platform does not change for this work.

**Decision:** the owner approved these screens on 2026-12-24. It replaces decision 9 of
`docs/superpowers/specs/2026-12-22-regulatory-catch-up-decisions.md` (no UI for either).

## Approaches

- **Destroy on the row, re-wrap on its own page (chosen).** A destroy acts on one institution's version; a re-wrap acts
  on every institution's keys, so an institution's record would misstate its reach.
- Both on the institution's Data keys tab: fewer screens, but a re-wrap there looks like it covers one institution.
- Loop the re-wrap until nothing remains: fewer presses, but it hides that each batch is a separate audited act, and a
  long request could be cut off part of the way.

## Rules

- Both need `tenant_data_key.rotate` with its view, tenant-wide in the platform organisation. One person acts alone.
- Destroy is offered only on a `DECRYPT_ONLY` version with no items under it. It takes a reason and the version number typed
  again, checked in the Server Action too. The version stays listed as Destroyed: the platform deletes nothing.
- Each re-wrap handles one batch (the platform's `rewrap-batch-size`, 500 by default) and takes a reason, since each is an
  audit row of its own. The page says how many were re-wrapped and how many remain.
- The platform has no read of how many keys are left, so the page can't say before the first batch.
- Every dialog mints one idempotency key when it opens. No key material is ever shown.

## Tasks

- [x] **1. Rules, contract and actions** (`modules/platform-administration/data-keys/`): `canDestroyVersion(version)`,
      `rewrapNotice(outcome)`, `kekRewrapSchema`, `destroyRequestSchema`, `rewrapRequestSchema`, `destroyDataKeyVersion`,
      `rewrapDataKeys`; copy for the platform's three destroy refusals in `lib/api/problem.ts`. Unit tests first.
- [x] **2. Destroy on the Data keys tab:** `DestroyDataKeyAction` in an Actions column shown to holders of rotate. Focus
      moves to the table when the button goes away.
- [x] **3. Encryption keys page** (`/platform-admin/encryption-keys`): `RewrapKeysPanel`, `loading.tsx`, and a navigation item
      before Failed jobs, gated on `tenant_data_key.rotate`.
- [x] **4. Fake API and browser tests:** both routes in the platform's order of checks, scenarios with a retired version and
      with keys under an older key-encryption key, axe on each new state, README.

# Tenant regulatory profile: implementation plan

**Goal:** an institution's administrator can read the regulatory rules that apply to it.

**Spec:** `docs/api/foundation-api.md` of the platform, "The tenant's regulatory profile", and the
catch-up decisions log. This plan is the design.

## Design

Page `/admin/regulatory-profile`, "Regulatory profile" in Tenant Administration navigation after
Settings, `requiresAny: ['regulatory_policy.view']`, `tenantWide: true`. Server-rendered, read only,
from `GET /api/v1/tenant/regulatory-profile` (never names a tenant).

- Card "Regulatory pack": pack name and code, regulator, licence class, market (country name),
  business date, version number, in force from, in force to ("Open" when null).
- Card "Languages": supported languages by English name (`Intl.DisplayNames`, so `sw` reads
  "Swahili"), the default marked. Note: "This application is shown in English." No switcher.
- Card "Parameters": table of parameter (humanized key, never a lookup by country), value and source
  citation, in key order. Value: boolean "Yes"/"No"; `MONEY` (`{"amount", "currency"}`) as its
  currency code then the amount, formatted from the decimal string through `lib/accounting`'s
  `formatAmount`, never `Number`, so `KES 5,000,000.00` (the currency's minor units, not trimmed);
  an object that is not a readable amount as compact JSON; an array joined with ", "; otherwise the
  text; `PERCENT` gets "%". Empty list: "This pack version sets no parameters."
  Unpaginated: one version's bounded set (at most 100), a named exception in AGENTS.md.
- `409 regulatory.binding_missing`: empty state "No regulatory pack is in force for your institution
  yet. A platform administrator binds one." `409 regulatory.pack_version_missing`: "Your
  institution's pack has no version in force on the business date." `403 forbidden` on the read:
  `ForbiddenState`. Any other failure: the usual `ErrorState`.

## Tasks

### Task 1: the whole page

- Create `modules/administration/regulatory-profile/{profile-contract,profile-service,profile-rules}.ts`
  with tests (snake_case zod transforming to camelCase; `value` is `z.unknown()`; `value_type`,
  `regulator`, `licence_class` open strings).
- Create `app/(authenticated)/admin/regulatory-profile/page.tsx` (+ components and tests as the
  settings page does them); add the navigation item and its test; make sure the route is protected
  the same way the other `/admin` pages are.
- Permission: `regulatory_policy.view` (VIEW, TENANT, LOW, module `regulatory`) in
  `e2e/fake-api/catalogue.mts`, held by the tenant administrator fixtures and not by limited roles.
- Fake API route for the profile (tenant context only; `tenant_context_required`, `forbidden`,
  `regulatory.binding_missing`), with a scenario for the unbound tenant.
- `e2e/regulatory-profile.spec.ts`: the page, the unbound state, forbidden, accessibility scan.
- AGENTS.md (paging exception) and the contract doc (the route).

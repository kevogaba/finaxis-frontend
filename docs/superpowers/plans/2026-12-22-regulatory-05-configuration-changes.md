# Configuration change history: implementation plan

**Goal:** a tenant administrator sees who changed which configuration value, when, and from what
to what.

**Spec:** the platform's `docs/api/foundation-api.md` (`GET /api/v1/tenant/configuration-changes`)
and `ConfigurationChangeController`. Read only. This plan is the design.

## Design

- `/admin/configuration-changes`, "Configuration changes" after "Audit trail",
  `requiresAny: ['config_change.view']`, `tenantWide: true` (the route is checked tenant-wide).
- Server-paginated, newest first, URL-state filters: from/to (dates in the institution's time zone,
  sent as instants: `occurred_from` inclusive, `occurred_to` exclusive, so "to" is the next day's
  start), entity type, actor if the audit page already offers that picker.
- Columns: when, who (and approver), what (entity type, column), change kind, old value, new value.
  A masked value reads "Hidden"; a missing side reads "—"; JSON `null` reads "Empty". Long values
  are truncated with the full text reachable, following the audit trail's table and drawer.
- Gate with `canTenantWide`; add `config_change.view` to the fake catalogue and tenant admin.

## Task 1 (the whole PR)

Contract, service, page, navigation, fake route mirroring the filters and error codes, e2e with
axe, README line.

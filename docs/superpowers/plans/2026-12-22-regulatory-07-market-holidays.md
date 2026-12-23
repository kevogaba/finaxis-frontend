# Platform market holidays: implementation plan

**Goal:** platform staff keep each market's public holidays.

**Spec:** the platform's `docs/api/foundation-api.md`, "Business Calendar (#507)", "Platform market
holidays" and its error table (binding: routes, bounds, codes). This plan is the design.

## Design

- `/platform-admin/market-holidays`, in the platform navigation, shown with `business_calendar.view`.
- Server-paginated list (date ascending) with URL filters: market (the deployment's markets as the
  onboarding wizard offers them), status, from, to. Columns: date, name, market, source, status.
- With `market_holiday.manage` (pairs with `business_calendar.view`): add (market, date, name
  1-200, source 1-500 code points; no second approver, so the form says it applies at once), rename
  and cancel (confirm) on ACTIVE rows.
- The future-date rule needs other tenants' business dates, so leave it to the platform and map
  `lifecycle.market_holiday_date_not_future` to the date field. Each `lifecycle.market_holiday_*`
  code gets its own safe message.
- Fake routes mirror status codes and check order. Add `market_holiday.manage` to the fake
  catalogue (platform only).
- `auth/permission-views.ts` gains the pair.

## Task 1 (the whole PR)

Contract, service, actions, pages, fake routes, unit, component and e2e tests with axe, README.

# Platform drift, slice 2a: adopt a chart template

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an institution with an empty chart previews the templates its regulatory pack offers, requests one, and a second person approves, rejects or the requester withdraws it.

**Architecture:** a new module, `modules/accounting/chart-templates`, on the shape of `mapping-sets`. The Templates tab joins the chart's tabs; a template and a request each have a record page.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), slice 2. Platform source: `ChartTemplateController`, `ChartTemplateAdoptionController`, `ChartTemplateGate` and `docs/operations/chart-template-adoption.md` at `d157449`. Platform pages are slice 2b.

## Rules

- Every route is tenant-wide. Reads need `gl_account.view`; request and withdraw need `chart_template.adopt`; approve and reject need `chart_template.approve`.
- A request is offered only while the chart has no account and no request is pending or approved. The requester never decides it, and only the requester withdraws it.
- An approval creates every account at once and can't be undone or repeated. The request's page shows the accounts, so nobody approves blind.
- The tenant's template list doesn't name the languages (AG-59). They come from the regulatory profile where the reader holds `regulatory_policy.view`; anyone else gets English, and a note says so.
- The offered templates are read as one page of 100, saying so when there are more: the tab's URL page belongs to the requests. Named exception in `AGENTS.md`.

## Tasks

- [x] Task 1: contract, rules, service and actions, test first.
- [x] Task 2: the Templates tab, the template page and the request page; the empty chart links to the tab.
- [x] Task 3: Approvals, navigation, capabilities and audit labels.
- [x] Task 4: fake API routes and scenarios with an empty chart, their contract spec, and the browser spec with axe.
- [x] Task 5: AG-59, `AGENTS.md`, README; `pnpm check` and the full e2e suite; screenshots.

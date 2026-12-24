# Platform drift, slice 2b: a pack's chart templates and reporting lines

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the platform's staff can read the chart templates and reporting lines of each regulatory pack.

**Architecture:** the pack record becomes tabbed: Versions (as it was), Chart templates and Reporting lines, with the header in `(record)/layout.tsx`. A template has a record page of its own. The accounts table is shared with slice 2a.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), slice 2. Platform source: `PlatformChartTemplateController` and `PlatformChartTemplateQueryService` at `d157449`.

## Rules

- Every route needs `regulatory_pack.view` in the platform's own organisation, as the pack routes do. All four are reads: the data is written by platform migrations only.
- A template is read by its own id, so a template under another pack's address is not found.
- The accounts arrive with every language. The table has one name column for each language on the page.
- The lines are those in force on a date; the platform uses today when none is given.
- The tab's address is `statement-lines`: `reporting-lines` is a form's address to `RouteSkeleton`.

## Tasks

- [x] Task 1: contract, query and service, test first.
- [x] Task 2: the tabbed pack record, the two tabs and the template page.
- [x] Task 3: fake API routes with their contract spec, and the browser spec with axe.
- [x] Task 4: README; `pnpm check` and the full e2e suite; screenshots.

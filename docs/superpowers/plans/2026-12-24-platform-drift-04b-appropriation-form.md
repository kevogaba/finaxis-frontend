# Platform drift, slice 4b: create and edit a surplus appropriation draft

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a maker can prepare a surplus appropriation, and correct their own draft, including one that was rejected.

**Architecture:** one form for both, in `modules/accounting/appropriations`, in the shape of the exchange-rate proposal: a zod schema that says what can be found here on its field, and Server Actions that name the platform's refusals. The values travel as one JSON string. The reserve picker reuses the manual journal's bounded chart read.

**Spec:** slice 4 of [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210), and `docs/superpowers/plans/2026-12-24-platform-drift-04a-appropriations.md`. Platform source: `AppropriationValidator`, `AppropriationPolicy` and `AppropriationPreparationService` at `d157449`.

## Rules

- `PUT` replaces the whole draft at the `row_version` the form was opened with; only the maker may, and only a draft.
- The statutory reserve is a figure, never an account: the platform uses the designated one.
- A transfer goes to an active, postable equity account in the functional currency that isn't a control, retained earnings or statutory reserve account. One a draft holds that no longer qualifies stays visible and blocks the save.
- A declared surplus is sent only with that choice. Whether the year may be declared is the platform's to judge.
- The regulator's minimum, one appropriation a year and the balance of retained earnings are judged at submit, not here.

## Tasks

- [x] Task 1: the form schema, the picker's accounts and the two actions.
- [x] Task 2: the form, its pages, New on the list and Edit on the record.
- [x] Task 3: fake API create and replace with their contract spec, and the browser spec with axe.
- [x] Task 4: README and AGENTS; the full e2e suite; screenshots.

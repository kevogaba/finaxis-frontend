# Platform drift, slice 6a: member numbering settings

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an administrator can set how member numbers are written: a prefix, the number of digits, and whether the branch code is included.

**Architecture:** three more entries in the settings module's typed list, with their own group and value rules. No new page or route.

**Spec:** slice 6 of [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210). Platform source: the tenant setting catalogue at `d157449` (#532).

## Rules

- The keys are `member_number_prefix`, `member_number_padding` and `member_number_includes_branch_code`.
- The form checks each value against the pattern or the bounds the platform publishes, before any call.
- The settings are the platform's to apply: the page changes no number that exists.

## Tasks

- [x] Task 1: the value rules, the labels and the edit dialog.
- [x] Task 2: the fake API's catalogue with its contract spec, and the browser spec.
- [x] Task 3: README; the full e2e suite; screenshots.

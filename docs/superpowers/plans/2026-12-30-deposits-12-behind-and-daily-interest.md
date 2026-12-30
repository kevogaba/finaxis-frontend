# Deposits 12: behind on deposits, and daily interest

**Goal:** staff see which members paid less than earlier months asked for, and finance sees what each savings product earned its members
each day.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 7.1 and 6.7. Platform #598 and #592.

## Decisions

- The list is the same as "Behind on shares", so both now use one `BehindList`; only their columns and words differ.
- The platform works it out as it is read and looks through a bounded number of members for each page. An empty page with a next one says
  there are more members to check, never that nobody is behind, and the page has no total.
- A row says since which month, what the earlier months still need, and the same with this month.
- "Daily interest" is a tab of a savings product. Nobody acts there. A day whose interest waits to be paid says so.
- The journal of a day is linked for a reader of posted journals.

## Tasks

- [x] `BehindList` out of the shares page, and the deposits page on it.
- [x] The daily interest tab.
- [x] The fake API, its scenario and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- "Behind on shares" looks and works as before.
- No member's name is in an address.

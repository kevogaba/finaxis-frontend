# Loans 7: late loans and a member's loans

**Goal:** staff see which loans are late, how much is overdue by how late they are, and every loan of one member on their record.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 5.8 and 5.9. Needs the platform's `GET /loans/arrears-summary`
and the filters `late`, `days_late_from` and `days_late_to`: deploy them first.

## Decisions

- The four steps (1 to 30, 31 to 90, 91 to 180, over 180 days) are the platform's own, so a tile and the list it opens always agree.
- Money of two currencies is never added up: a tile names each.
- A tile without a late loan says "Nothing overdue" and opens nothing. A total that can't be read says so, and the list still shows.
- A member's Loans tab shows what was lent in place of the member. Applications join it with their own screens.
- A loan's record links to that tab.

## Tasks

- [x] The steps, their address and their totals, with their tests.
- [x] The Late loans page and its place in the menu.
- [x] The Loans tab on a member's record.
- [x] The fake API's filters and totals, and the browser specs.

## Review focus

- A loan is late by the platform's count of days, never worked out here.
- A branch filter narrows the totals and the list alike.
- A reader of some branches is told that others may have more.

# Payments 22: what an employer paid

**Goal:** staff import what an employer says it deducted, see how it differs from the list, join it to the payment, and have the members
credited.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 6. Platform #581, which is merged, with the
additions of this work: totals for each result, naming unpaid people by payroll number or result, and an employer's receipts.

## Decisions

- Each file has a page of its own under its month, instead of a tab on the month: a month can have several, because a refused or
  rejected file is sent again.
- A payment that covers the file asks for nobody else, and the button says that the members are credited at once.
- Who stays unpaid is named by payroll number: typed, pasted from a spreadsheet, taken from a text file, or everybody with a result.
  Nobody ticks names one by one, because an employer has thousands.
- The form says how much is still to be named, except for people named without an amount, whose deduction only the platform knows.
- When the platform refuses one person, the page names their payroll number.
- "Go on crediting" is for a count that stopped. The dialog says so.
- The month offers no new list and isn't closed while a file is unfinished.

## Tasks

- [x] Contract, query, rules, forms, service, Server Actions, and their tests.
- [x] The import form, the file's page, the payment form, and the files on the month's page.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No payroll number, name or amount goes into a URL.
- The person who said who stays unpaid can approve it only where the institution turned the second person off.

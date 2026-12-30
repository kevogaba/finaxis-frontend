# Payments 21: what an employer is asked to deduct

**Goal:** a person starts a month with an employer, checks the list of what each member who works there should pay, and downloads it to
send.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 6. Platform #575, which is merged.

## Decisions

- Check-off is an item of its own in the menu: it belongs to neither a till nor a bank account.
- One form starts the month and has its list made. Where the list is refused after the month was opened, the month's page offers to
  make it, so nothing is lost.
- The list is made in the background, and the page keeps itself up to date until it is there.
- "Left out" is a choice of the list's filter, with the reason for each person.
- The page says "lines" and not "members": the platform counts one line for each thing a member pays, and the file has one for each
  member (PG-20).
- A list can be made again until the employer answers it. The form warns that one already sent must be sent again.
- What the employer paid is the next pull request.

## Tasks

- [x] Contract, query, rules, form, service, Server Actions, and their tests.
- [x] The list of months, the form, the month's page, and the file through a same-origin route.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name, payroll number or amount of a member goes into a URL.
- Nobody who only views check-off can download the file.

# Payments 15: cash paid out at a till

**Goal:** a teller pays a member what is approved to be paid in cash, from their own till.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 4 (the board PayCash). Platform #578 (V120), which
is merged. A withdrawal of savings (platform #595, not built) makes an ordinary payout in cash, so it is paid here too, at the same till.

## Decisions

- My till gets Pay cash out, beside Take cash. It asks for the member's number, and lists everybody who can be paid now below.
- "Identity seen" must be chosen before the cash is paid. It reminds the teller only: the platform keeps nothing of it, and the page says so.
- A till above its limit may pay, because paying brings it below. One that holds less than the payout can't.
- Above the teller's own limit the platform refuses, and the page then offers to ask a colleague, as Take cash does. The approval names the
  payout, so it is good for that one alone.
- Paying is final. The page that follows says to give the member the cash, and that it must not be paid again.
- The payout's own page offers "Pay it at my till" only to a teller whose till can pay it now.

## Tasks

- [x] Rules, forms, Server Actions, and their tests.
- [x] The two pages, My till, the payout's page, the approval's page.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No name or number of a member in an address, a title or a log line.
- Nothing suggests giving cash before the platform recorded it.

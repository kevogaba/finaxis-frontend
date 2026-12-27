# Payments 9: cash above a teller's limit

**Goal:** a teller whose limit doesn't cover a member's cash asks a colleague, and takes it once the colleague approves.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 3 (the board AskApproval). Platform #578 (V120),
which is merged.

## Decisions

- The limit is the platform's to judge, so asking is offered only after it refused the cash. Nothing was recorded then.
- The request names the member and the amount alone. The split is made again when the cash is taken, on what the member owes then.
- After asking, the teller waits on the request's own page, which shows the decision by itself. The request is also on My till, until it is
  used or the till closes.
- An approved request opens Take cash with the member, the amount and the approval's id in the address. The page checks that it still
  fits before it sends it.
- Requests are a third tab of Tills and cash, because who decides them looks after the tills. A teller approves their own only where
  `require_maker_checker_for_teller_limits` is off, and never rejects their own.
- A payout's request is shown and decided here too; asking for one comes with payouts.

## Tasks

- [x] Contract, query, rules, services, Server Actions, and their tests.
- [x] The tab, the record, asking from Take cash, and My till.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An approval is sent only for exactly its member, amount and session.
- No name or number of a member in an address, a title or a log.

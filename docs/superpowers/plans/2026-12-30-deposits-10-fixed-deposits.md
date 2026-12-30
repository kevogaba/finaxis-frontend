# Deposits 10: fixed and call deposits

**Goal:** staff place a fixed or call deposit, say what happens to its money at the end, ask a call deposit back, and ask to end one early
knowing what it costs the member.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 3.4 to 3.6. Platform #596 (terms) and the early-ending figures
of the platform's read-only additions, which must be deployed first.

## Decisions

- All of the account's money is placed. When the member's other savings pay for it, the platform moves and places in one step, so the form is one
  too: the account it comes from, the amount, the months, and what happens at the end.
- The form shows the rate for the amount and the day the deposit ends, worked out as the platform does. The rate is left out for a reader who
  can't see the product's rules.
- A call deposit asks for neither months nor the end: the member says so when they ask for the money back, which can't be taken back.
- What happens at the end can be changed until the deposit ends, so it asks no last question. Placing and asking back do.
- "End it early" is a page of its own, not a dialog: the figures come first, then the reason. Whoever approves sees the same figures on the
  request. Where the law states no tax yet, or yesterday's interest isn't worked out, the page says so and has no form.
- The rate, the early figure and the tax are never worked out from the account's interest here.
- The "Terms" tab is there for fixed and call deposits only.

## Tasks

- [x] The terms' contract, rules and schemas, with their tests.
- [x] The three forms, the figures, the tab and the overview's card.
- [x] The fake API, its scenarios and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- No page offers to take or move money out of an account whose deposit runs.
- A refusal after the last question keeps what was typed.
- A group's or company's money is never paid out at the end without the people who sign.

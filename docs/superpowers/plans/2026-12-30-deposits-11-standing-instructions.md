# Deposits 11: standing instructions

**Goal:** staff record what a member wants moved from their savings again and again, see what became of each day, and pause, start again or
end it.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, board 3.7. Platform #597.

## Decisions

- A "Standing instructions" tab on a savings account that is not a fixed or call deposit: money leaves those only at their end.
- The form has two steps, what to move and when, because it asks more than eight things. It offers only the places the person may send money
  to: an account of the member or what they owe with `savings.transfer`, the member with `savings.withdraw`.
- It needs no selected branch: the platform carries it out itself when a day ends.
- An instruction is never changed. The person ends it and records another, so the page offers no edit.
- The list says how the last time went, with the reason in plain words, because a failed day is what a member asks about.
- Pausing, starting again and ending each ask one question. Ending can't be undone, and its question says so.

## Tasks

- [x] The contract, rules and schemas, with their tests.
- [x] The tab, the form, the instruction's page and its acts.
- [x] The fake API, its scenario and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Money of a group or company is sent to it only with the people who sign.
- A paused or ended instruction never shows a next day.
- The form keeps what was typed when the platform refuses it.

# Deposits 6: taking savings out

**Goal:** staff take money out of a member's savings, or record that the member announced a large withdrawal, and follow what became of it.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, the boards about withdrawals. Platform #595 (`V132`) and the read of what a
withdrawal would meet (`withdrawal-outlook`).

## Decisions

- One form. Above the by-laws' amount it records a notice instead, and says so before anything is sent: nobody has to know the rule first.
- The page says how much can be taken now, what stays, the charge and how many withdrawals are left this month. When none can be made, it says why
  and shows no form.
- The money leaves the account at once and its payment follows. The page and the record say so, and that it comes back when the payment fails.
- Cash is the teller's to pay, so the record points to the payout. Nobody approves it but above a teller's limit.
- A withdrawal posts to the ledger, so the account's branch must be selected. A notice posts nothing, but is recorded on the same page.
- Who must sign for a joint, group or company member is ticked, at least as many as their mandate asks for.
- Member deposits have no withdrawal, so nothing here is offered on them.
- Every withdrawal is one list, the notices that wait in a tab of their own with the day each can be paid from.

## Tasks

- [x] Contract, query, rules and schemas, with their tests.
- [x] The form, paying a notice, taking one back.
- [x] The two lists, the record, and the waiting notices on the account.
- [x] The fake API's routes and scenario, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An amount above what can be taken, or a notice's amount, never reaches the wrong route.
- A repeated submit takes the money once.
- Nobody without the permission at the account's branch is shown the form.

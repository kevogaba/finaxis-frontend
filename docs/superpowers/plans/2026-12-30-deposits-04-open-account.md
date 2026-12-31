# Deposits 4: opening and changing an account

**Goal:** staff open an account for a member, and record what the member agrees to about it.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, the boards about opening an account and the monthly amount. Platform
#588 (`V127`).

## Decisions

- One form opens either family. What is chosen decides what is asked: a child for a child's savings, a goal for those saving towards one, a
  monthly amount and where the interest goes for member deposits. No choice asks for more than five fields.
- The member is found by number first, through the search's body, and only their id goes in the address. From their record the form opens at once.
- An account opens empty in the member's home branch, and needs no second person. The page says both.
- Only what can be opened is offered: products with rules in force, less the member deposits the member already has. The platform still decides.
- A fixed or call deposit opens like any savings account. Its period starts once the money is in, on a page of its own (deposits 9).
- A monthly amount starts this month or in one of the next twelve. Earlier ones stay, and the history says which one counts now.
- The by-laws' least monthly amount is checked in the form where the reader may see the by-laws, and by the platform always.
- Changing the details of a savings account sends all of them, because the platform replaces what was stated.

## Tasks

- [x] Schemas and bodies, Server Actions, what can be opened, with their tests.
- [x] The two steps of opening, from the lists and from the member's record.
- [x] The monthly amounts, the choice of the interest's route, the details of savings.
- [x] The fake API's routes and scenario, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- A value typed for one product is never sent for another.
- Nobody without the permission at the member's home branch is shown the form.
- A repeated submit opens one account.

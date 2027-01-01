# Loans 5: insiders and core capital

**Goal:** an institution keeps the register of people who stand close to it, and the core capital that limits what one member may owe,
each agreed by two people.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 1.12 to 1.14. Platform `LoanInsiderController` and
`CoreCapitalController` (#606, V138).

## Decisions

- One page with two tabs, because both are what every application is checked against. Somebody who reads one of them lands on it.
- A member is found by number, which stays out of the address. Their name is read for each row, and a reader who can't view them sees a
  short id.
- The staff login is asked of whoever may look for users. Without it the platform can't tell that somebody decides on their own loan, so
  the form says so to everybody else.
- An entry never changes: it ends, on a day that a second person agrees to, and a new one is added.
- The most one member may owe is worked out from the approved figure and the regulatory pack's two percentages, exactly. Where the pack
  states none, the page says that applications can't be checked, and no percentage is assumed.

## Tasks

- [x] The contracts, the rules, the schemas and the actions of both, with their tests.
- [x] The two lists, records and forms.
- [x] The fake API's routes, with their spec.
- [x] The browser specs.

## Review focus

- Whoever asked for an end never agrees to it while the switch is on, and may still drop it.
- A relation typed before the reason was changed is not sent.
- An approved figure replaces one of the same date only; the latest date is the one in use.

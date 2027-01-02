# Loans 6: the members' loans

**Goal:** staff find a loan, see what is owed on it and what is late, follow what happened to it, and print its statement and the amount that
clears it.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 5. Platform `LoanAccountController` and its
neighbours (#609 to #616), with the filters and the `payments` of a loan that the platform adds for these screens: deploy it first.

## Decisions

- Reading only. Each act on a loan (pay it from deposits, waive, change) comes with the pull request of its own screens.
- The module opens on this list. A loan is read at its branch, so a grant at one branch opens it, and the page says what it leaves out.
- A loan number is matched whole. A member's loans are found from the member, so no name goes in the address.
- How late a loan is replaces "Running" in its chip, and what is overdue replaces its next payment.
- A statement follows the loan itself, as the platform's does. What is owed in interest, fees and penalties is listed beneath it, on the
  page and on the paper.
- What clears the loan is a page of its own with its date, because it changes every day. Nothing is stored.
- Papers carry the member's number and never their name. The browser prints them, and the whole statement is read first.
- An earlier plan of payments stays readable: the address says which.

## Tasks

- [x] The contract, the query, the rules and the service, with their tests.
- [x] The list, the record's five tabs, the statement and the clearance.
- [x] One print sheet for deposits and loans.
- [x] The fake API's routes and its seeded loans, with their spec.
- [x] The browser specs.

## Review focus

- A penalty or a fee is overdue as soon as it is charged, so it counts in the overdue amount.
- A closed loan shows no next payment, no lateness and nothing to clear.
- A sealed cursor that expired or went stale starts the statement again and says why.
- A reader of one branch is refused another branch's loan without being told whether it exists.

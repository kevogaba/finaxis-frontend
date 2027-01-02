# Loans 10: applications

**Goal:** an officer writes down what a member asks for, adds the papers, sends it to be decided, and anybody who may see it can tell where
it waits.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 2. Platform `LoanApplicationController` and its
neighbours (#608), with the product's name and `waiting_for_me` that the platform adds for these screens: deploy it first.

## Decisions

- The list has three tabs: all applications, what waits for the reader, and what waits for a signature or its money. The platform answers who
  may decide on what, so the second is its list and never worked out here.
- A member is found by number or from their own record, and only their id goes in the address.
- The application is three short forms: the loan, the income, and the loans elsewhere. An estimate of the instalment stands beside the first,
  worked out by the platform's calculator.
- Only the person who wrote a draft down changes it. The page says so to anybody else who could have.
- The income is behind its own permission and is read only when its page is opened, because the platform records every reading.
- A product that needs guarantors or property says, before the form is sent, that it can't get past the security step yet.
- The record says what is missing before the application can be sent, in the order a person would fix it.
- Room is left for an application a member makes online: where it came from is shown, and nothing else is built.

## Tasks

- [x] The contract, the query, the rules, the form schemas and the actions, with their tests.
- [x] The list and its tabs, the record and its tabs, the forms and the papers.
- [x] The New application button on a member's Loans tab.
- [x] The fake API's routes and its seeded applications, with their spec.
- [x] The browser specs.

## Review focus

- An application sent back can be changed and sent again, and keeps its earlier round.
- A reader without the permission for income is told so, and the page asks for nothing.
- Two people change a draft at once: the second is told to load it again and keeps what they typed.

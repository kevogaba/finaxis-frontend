# Payments 23: everything that waits for a decision

**Goal:** whoever approves in Payments finds all of it in one list, and Home says how much waits.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 7. It needs `GET /payment-approvals` of this work's
platform pull request.

## Decisions

- One list of eleven kinds, only those the reader may decide, only in the branches where they may.
- A teller's request comes first, because somebody stands at the counter. The rest is in order of age.
- The list decides nothing: the kind links to the page that shows what an approver has to see.
- What the reader asked for is left out. "Asked by: Me" shows it, for institutions that turned the second person off.
- Filtered by branch, the list leaves out what belongs to no branch, and says so.
- Home counts these on the Payments card.

## Tasks

- [x] Contract, query, rules, service and their tests.
- [x] The page, the menu item and Home's count.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Each kind opens the page that offers the decision.
- Nobody is told of a request they may not decide.

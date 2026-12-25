# Members 09: employers

**Goal:** the institution's register of employers: find one, register it, propose a change to it, close and reopen it, and decide what somebody else proposed.

**Architecture:** `modules/members/employers/` beside the other member domains, built as authority limits are (contract, query, rules, service, actions, components), with pages under `/members/employers`. The forms reuse the application's form parts.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (Employers and employment); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Employers". Platform at `8161a2e` (platform pull request 775).

## Rules

- **Who.** `employer.view` held anywhere reads the whole register: an employer has no branch. `employer.manage` and `employer.approve` count tenant-wide only, each with the view.
- **The workspace** opens for `member.view` or `employer.view`. A holder of the second alone is sent from the Register to Employers, and is told so on the member pages.
- **One proposal waits at a time**, and it is part of the employer. The record shows it in its own card, "Waiting for approval", above the approved details, which stay as they are until the decision.
- **The proposer** may only withdraw. Everybody else who approves may approve or reject. Nothing is offered that the platform would refuse.
- **What is sent.** Codes go in capitals without spaces, as the platform keeps them. A change sends both values, because a check-off code left out proposes its removal, and the form says so. A rejection's reason is one line, so line breaks become spaces.
- **The list** has a search (name or code), a status and "Waiting for approval", all in the URL. Without a status it also shows rejected and withdrawn registrations.

## Tasks

- [ ] Contract, query, rules, schemas, service and actions, each with its tests.
- [ ] Fake API: `routes/employers.mts`, seeds in the `members` scenarios, `e2e/fake-api-employers.spec.ts`.
- [ ] Access and navigation: `members-permissions.ts`, `members-navigation.ts`, the Register's redirect, the member pages' own gate.
- [ ] Pages: the list, the record, Register employer, Edit employer. Their browser tests, accessibility included.
- [ ] The contract document, the plan index, `docs/ui-patterns.md` if a rule changes. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- A waiting change that only removes the check-off code has `proposed_name` set and `proposed_check_off_code` null: the card must say "Removed", not "None".
- A change that keeps the code must not read as a change of the code.
- A decision on an employer that somebody else has just decided is refused as stale, never as a success.
- A reader who lacks `member.view` must not meet an error page when they open Members.
- A long employer name must not push the header's buttons off a 375 px screen.

# Payments 24: ending the day

**Goal:** whoever closes the day sees what holds it open and where to settle it, and nobody is stuck when something can't be
settled today.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 7. The platform's rules are its #582 (V124):
the day ends when no blocking check fails, or under a request that a second person approved.

## Decisions

- The requests to end a day anyway live under Administration, Business date, beside the button they replace, not in Payments'
  Approvals: they cover journals and fiscal periods too.
- The readiness card shows what is still to do first, each with a link to the page that settles it, for a reader who may open it.
- While something holds the day open, Start close of business and Advance date are left out and "End the day anyway" asks a
  colleague instead. Someone who can't read the checks keeps Advance date, and the platform's refusal explains itself.
- An approval covers the listed things on that day only. Whoever approves doesn't end the day while the second-person setting is on.
- A missing statement, unidentified money or a difference past its last day can be left for tomorrow with a reason, from its own
  page. It is asked again the next day. The third tab of Statements lists every reason given.
- The receipts clearing account and reconciliation breaks have no link: no page settles them alone.

## Tasks

- [x] Contract, rules, service, actions and their tests, for the requests and for what is left for tomorrow.
- [x] Business date's two tabs, the request's record, the readiness card.
- [x] Leaving things for tomorrow on the statements page and on the records of a difference and of unidentified money.
- [x] The fake API's gate, requests and reasons, and the specs.
- [x] `pnpm check`, browser tests, one commit, screenshots.

## Review focus

- The page never offers to end a day that the platform will refuse.
- Nobody is offered the approval of their own request while the setting is on.

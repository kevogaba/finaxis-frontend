# Shares 2: the Shares workspace and its products

**Goal:** an institution creates its share products, proposes each one's terms, and a second person decides them.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 1.3 to 1.6. Platform at `b108b93e`:
`ShareProductController.kt`, `ShareProductVersionController.kt`, `ShareTermsPolicyChecks.kt`.

## Decisions

- Shares is a route-level workspace (`/shares`), wired as Members is. Products is its only page so far, so `/shares`
  redirects there. Accounts takes that place in the next but one pull request.
- Everything here is checked tenant-wide: a product has no branch, so a branch grant opens nothing.
- A product's name, code and type never change, so they have a form of their own, before the terms (7 fields).
- A refund is never offered: no market's law allows one (ADR 0064 S1). The pages say so in a sentence, and the
  request always sends `NEVER`.
- New terms start from the approved ones, without the start date and the regulator's reference: both belong to one
  version alone.
- A version that waits shows what it changes beside the approved terms, before its whole terms.
- The proposer withdraws, never rejects, and approves only while the institution has the second person switched
  off. The page reads that switch for the proposer alone. Unreadable, the platform's refusal explains.
- The thirteen share and dividend permissions join `auth/permission-views.ts` and the fake catalogue now, because
  the pin between them covers the whole catalogue.

## Tasks

- [x] The workspace: module, access, navigation, shell, Home card, route protection.
- [x] Contract, schemas, rules, service, actions, and their tests.
- [x] The products list, a product, a version, and the two forms.
- [x] The fake API's routes and scenarios, and the specs.
- [x] `docs/backend-share-gaps.md`, README, AGENTS.md.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Terms the regulatory pack does not cover yet: the message says who can add it, not "try again".
- Compulsory shares below the by-laws' minimum are refused at the minimum's own field.
- A currency without decimals refuses them in the price and the minimum.
- A person without `account_mapping.view` can't choose a mapping set: the page says why before the form.
- A version's address under another product's id is not found.

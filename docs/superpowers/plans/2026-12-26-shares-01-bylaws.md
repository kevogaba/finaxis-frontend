# Shares 1: the by-laws' step "Shares and dividends"

**Goal:** an institution states its six share by-laws, and a new version never drops one that was stated.

**Spec:** `docs/superpowers/specs/2026-12-26-shares-module-design.md`, boards 1.1 and 1.2. Platform at `b108b93e`:
`BylawParameterCatalog.kt`, `SocietyPolicy.kt`.

## Decisions

- The form sent four values only, so a version proposed from one that states share by-laws lost them. It now carries all ten.
- Eleven fields are more than one form holds, so it becomes a `WizardForm`: Membership (5), Shares and dividends (6), Review.
- The six are optional. An empty one is left out of the request, reads "Not stated" and says what the platform then does.
- The review and the version's record show the same two lists (`membershipItems`, `shareItems`).
- A failure stays on Review, unless it names a field: then its step opens.

## Tasks

- [x] Contract, form rules, labels, and their tests.
- [x] The wizard and its tests.
- [x] The record's "Shares and dividends" card.
- [x] The fake API's six keys, the scenario's approved version, and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- "Zero" and "not stated" are different answers: a minimum of 0 and 0 months are sent, an empty field is not.
- "No" for unpaid shares is sent as `false`, never dropped.
- A stated by-law can be taken back: emptying it leaves it out of the new version.
- A currency without decimals refuses them in the minimum as in the fee.
- A version of an older platform, with four keys, still reads.

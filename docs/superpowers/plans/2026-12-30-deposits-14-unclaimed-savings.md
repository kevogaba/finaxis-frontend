# Deposits 14: unclaimed savings

**Goal:** staff follow what the law asks for before savings nobody uses leave an account, and a second person approves where the money goes.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, boards 7.1 to 7.3. Platform #599 (ADR 0068 N10).

## Decisions

- One menu entry, "Unclaimed savings", a paginated list and a record for each account. The platform opens a case by itself, so nothing here adds
  one, and the empty list says when one appears.
- The record shows the steps the law asks for: the member told, the next of kin told, the days over, the minute of the general meeting where one
  is needed, and the approval. What is next is the page's one filled button.
- Why the money can't leave (the member used the account since, it is frozen, part of it is held) is said before anybody asks.
- Approving empties and closes the account, so it is offered only with the account's branch selected, and the dialog says what becomes of the money.
- A member who comes back is the account's own request, "Bring back into use", asked here too. When the reserve holds the money, approving it pays
  the money back, so that also needs the branch selected.
- The authority's money is claimed from the authority: only its reference is recorded.
- The minute form and the list of steps are shared with the yearly interest now.

## Tasks

- [x] The list, the record, its dialogs and its minute.
- [x] Its kind on the approvals page and its switch in Settings.
- [x] Unit tests of what each person can do, the fake API, its scenarios and the browser specs.
- [ ] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Nothing offers to propose or approve while a day of the notice is left or the member came back.
- The request page of an account that isn't closed asks for no branch, as before.

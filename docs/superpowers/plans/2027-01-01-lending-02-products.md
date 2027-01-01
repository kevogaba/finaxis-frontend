# Loans 2: the workspace and the loan products

**Goal:** an institution says what members can borrow and under which rules, one person proposes them and another approves them after
seeing what they change.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 1.2 to 1.7. Platform `lending` module at `55ceec2`
(#605, `V139`; the approval rules of #606, read only).

## Decisions

- `/loans` opens on the products until the loans themselves have pages. The module is shown to whoever holds one of its view permissions.
- The rules are a form of seven steps with at most 8 fields each. Charges are a list with a small dialog, because a loan can have several.
- New rules start from the ones in force, so changing one leaves the rest as they were. The approver reads a table of only what changes.
- What the platform judges is not judged twice: the form checks shape and the by-law's bounds are shown beside their fields. A refusal
  that names a field goes back to the step that holds it.
- Guarantors and property can be set, with a plain warning: nobody can confirm them in Finaxis yet, so an application waits at that step.
- What loans and deposits products have in common (the table of changes, the product's state, the "who may decide" rule) moved out of the
  deposits module and both use it.
- The worked example on the approval page and the calculator come next, with the platform's own quote.

## Tasks

- [x] The Loans workspace: access, navigation, Home, the app switcher, the protected routes.
- [x] Contract, rules in words, form schemas, service and Server Actions, with their tests.
- [x] The list, a new product, its rules, its versions, the form and the approval.
- [x] The fake API, its scenarios and the browser specs.
- [x] `pnpm check`, one commit, screenshots.

## Review focus

- Rules approved for a later day end the ones before them at once, although those still apply until then: the list shows today's.
- A proposal without the payments switch, a mapping set or approval rules is stopped before the form, with the page that settles it.
- A reader, the proposer, and a proposer whose institution needs no second person each see only what they may do.

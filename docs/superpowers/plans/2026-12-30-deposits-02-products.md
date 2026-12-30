# Deposits 2: the module, and its products

**Goal:** an institution sets up what its members can save in: products for savings and for member deposits, with rates and rules that a second person approves.

**Spec:** `docs/superpowers/specs/2026-12-30-deposits-module-design.md`, the boards about products. Platform #587 (`V126`) at `11aabf6e`.

## Decisions

- `/deposits` is a workspace of its own, "Deposits and savings". Only Products is in its menu for now; each later step adds its page.
- The two families are two tabs, and the module names their routes and permissions in `families.ts` alone.
- "Rules" is the word on screen for the platform's terms, because a fixed deposit has a term of its own.
- A savings product's rules take a form in four steps, and what a kind doesn't have is never asked. A member deposit product has four
  fields, so one page.
- New rules start from the approved ones, without their start date. The review shows what the approver will read, in the same words.
- What applies today is found by date, not by status (DG-3).
- A charge of nothing is left out of what is sent, because the platform refuses a charge of zero.
- While payments can still be taken without a receipt the platform refuses every rule, so the pages say so first and link to the setting.

## Tasks

- [x] The workspace: guard, navigation, app switcher, Home's card, the paired permissions, the approvals switch in Settings.
- [x] Contract, rules in words, form schemas, service and Server Actions, with their tests.
- [x] The products list, a product's record with its versions, the two forms, and a version's record with the decision.
- [x] The fake API's routes and scenarios, and the browser specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An approver never approves a change that can't be shown beside the approved rules.
- Rules approved for a later day don't hide the ones in force until then.
- Changing the kind of interest to none sends no rate that was typed before.
- Nothing on a member deposit page says or suggests that the money can be taken out.

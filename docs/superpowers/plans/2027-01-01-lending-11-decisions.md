# Loans 11: decisions

**Goal:** a person who may decide at the step an application waits at sees what they need on one page, and says yes, sends it back or refuses it.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 3. Platform `LoanDecisionService` (#608).

## Decisions

- One page for the seven kinds of step. Its title, its yes and what the yes does come from the kind (`STAGE_WORDS`).
- The amount is chosen first and is in the address, because the checks are worked out for it. Less may be agreed to, never more.
- What a yes needs is said before it is asked: a loan the law is against and security that can't be confirmed leave no yes to choose.
- A failed check is set aside by name at a step that approves, with the note. Checks somebody set aside before aren't asked again.
- The reason of a refusal comes from a list, and the page shows the sentence the member will read. The note stays with the staff.
- Nobody is offered a decision on what they wrote down, sent or decided on. The rest (a relative, a limit) is the platform's answer, explained.
- A person who may not see the income decides without the checks, and the page says so.
- Limits for approving a loan are set under Authority limits, which knew journals only: it now knows every class of act that the platform has.

## Tasks

- [x] The rules, the form's schema and the action, with their tests.
- [x] The page, the amount to check and the form.
- [x] The classes of act under Authority limits.
- [x] The fake API's decisions and its seeded applications, with their spec.
- [x] The browser specs.

## Review focus

- Two people decide at once: the second is told that the application moved on, and keeps what they typed.
- Checking another amount with a half-written decision asks before it is lost.
- A vote that isn't the last leaves the application waiting, and says how many have voted.

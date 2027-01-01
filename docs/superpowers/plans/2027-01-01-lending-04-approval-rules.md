# Loans 4: the approval rules

**Goal:** an institution writes down who decides on which loans, a second person approves it, and anybody can see which stages one loan
would go through.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 1.9 to 1.11. Platform `LoanApprovalPolicyController` and
`LoanPolicyRules` (#606, V138).

## Decisions

- "Approval rules" on the screens, a policy in the code, because people ask who approves and not for a policy.
- A version is whole: the form sends every stage at once, and the next version starts from the approved one and keeps its code.
- Each stage is a form of its own, of at most eight fields. Where the people are is asked of officers only, and what a no does of those
  who vote; changing the kind puts the other back.
- The whole set is checked before it is sent, by the platform's own rules: each amount has somebody who decides, the board sees every
  loan to an insider, and stages with one number share the amounts without a gap. Whether the law asks for the committee on every loan is
  the platform's to say.
- "Try a loan" is the platform's answer, and its question is the page's address. It names an amount and a kind, and nobody.
- Who decides sees the stages proposed beside those approved now, and isn't offered Approve when those can't be read.

## Tasks

- [x] The contract, the rules in words, the form's schema and the actions, with their tests.
- [x] The list, the record with "Try a loan", and the form.
- [x] The fake API's writes and its preview, with their spec.
- [x] The browser specs.

## Review focus

- A stage for loans up to 100,000 takes one of exactly 100,000, and the next one doesn't.
- A stage for some loans only never counts towards "somebody decides on every amount".
- The rule that the applicant and whoever captured a loan never decide on it has no switch here, because no stage has a field for it.

# Loans 3: the calculator and the worked example

**Goal:** anybody who can see the loan products can tell a member what a loan would cost, and an approver sees what new rules come to
before approving them.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 1.5 and 1.8. Platform `LoanQuoteService` (#607), which
stores nothing and answers for a version of any status.

## Decisions

- Every figure is the platform's. The browser works nothing out, so the calculator and the real schedule can't disagree.
- The question is the page's address: it names a product, an amount, a number of instalments and a day, and nobody. Back, refresh and a
  shared link keep it.
- The product's limits stand beside the fields, and what the platform refuses is said beside the field it names.
- The printed paper names the institution and the product, says that it is no promise, and carries no member.
- The approver's example is one loan that both versions allow, as near to 100,000 over 12 instalments as they let it. It decides nothing:
  when there is no such loan, or a quote can't be had, it is left out.

## Tasks

- [x] The quote's contract, the question in the address and the figures in words, with their tests.
- [x] The page, the form and the printed paper.
- [x] The example on the approval page, and the links from the products.
- [x] The fake quote and the browser specs.

## Review focus

- An address put together by hand asks nothing, and a product without rules in force isn't offered.
- The last payment takes what rounding left, so "Each month" doesn't count it.
- A rise in the smallest amount above the old largest one leaves no loan to compare.

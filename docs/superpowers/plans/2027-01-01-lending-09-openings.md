# Loans 9: the loans that ran before

**Goal:** a society that moves in states each loan that is still owed, one by one or from a file, and the loan goes on from there.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards 7.1 to 7.4. Platform #618 (`V148`).

## Decisions

- One more tab of Accounting's opening batch, after Savings: Loans. It uses the same comparison, file guide, check and load, and form page as
  shares and deposits. What members owe is a debit, so the comparison is told which side it reads.
- Three comparisons: what is owed of the loans, the interest on them, and charges and penalties. The last has no control account, so the page
  shows the figures and says that the batch's own lines must add up to the same, which is checked on approval.
- A loan has 17 facts, so it is added and changed in three steps: the loan, what is owed, what comes next.
- A loan is known by its old number, which it keeps. Listing the number again replaces it; owing nothing takes it out.
- What doesn't fit together is said at the step where it can first be seen, by the platform's own rules.
- Some of a member's deposits may be kept back for a loan, so the page says to add deposits first.
- Somebody who may prepare a batch but reads neither members nor products types the member number and the product code, as for savings.

## Tasks

- [x] The shared comparison reads either side.
- [x] Contract, rules, schemas, the file's columns and the messages for its rows, with their tests.
- [x] The tab, the three steps and the import page.
- [x] What the opening balances say about loans, and why a batch can't be submitted, approved or reversed.
- [x] The fake API's routes and scenarios, and the browser specs.

## Review focus

- Shares, deposits and savings behave as before.
- A loan is replaced or removed by its old number alone.
- A loan whose last payment has passed: all that is owed is late, and no day comes next.

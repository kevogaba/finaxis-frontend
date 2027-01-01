# Loans 15: loans paid from deposits or shares, and members who leave

**Goal:** staff can ask that a member's own deposits, savings or shares pay their loan, a second person approves it, and a member's exit says which loans hold it.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 7. Platform #611 (offsets), #558 and #600 (the requests), #616 (exits).

## Decisions

- It is asked for from the loan's More actions. The page lists the member's accounts that can pay, each with what can be used: what is free of it and what is kept of it for this very loan. Deposits, savings and shares are never added together.
- A frozen or closed account, an empty one and one whose fixed or call deposit runs are left out.
- Shares are offered only when the loan is late or the member is leaving, because the law allows nothing else. They need the reason and the officers who decided, so only somebody who can look for staff can ask for them.
- The most that can be asked for is the lower of what the account gives and what clears the loan today.
- The request opens on its own page under Deposits or Shares, where it was read, rejected and taken back already. Approve is there now too, so one request has one page.
- Approving pays the loan in its branch's books, so that branch must be selected, whatever the branch of the account. Where Approve is left out the page says why.
- A member's exit says that a loan still runs or an application is open, with a link to each.

## Tasks

- [x] The rules of an offset, its form, actions and page, with their tests.
- [x] Approve on the two request pages, and the loan's number in both lists.
- [x] The words and links of an exit that loans hold.
- [x] The fake API's asking and approving, which move the loan and the account together.
- [x] The browser specs.

## Review focus

- The account loses money, or the loan is paid, while the request waits: nothing is booked and the refusal says which.
- The member's notice has not ended: the approval is refused and says to wait.
- The person who approves may open the deposits but not the loan: they can still reject.
- All branches is selected: the page names the branch to select.

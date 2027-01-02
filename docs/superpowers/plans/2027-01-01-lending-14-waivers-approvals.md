# Loans 14: waivers, and one approvals page

**Goal:** a member need not pay a penalty, interest or a fee when two people agree, and everything in Loans that waits for a second person is in one place.

**Spec:** `docs/superpowers/specs/2026-12-31-lending-module-design.md`, boards of section 6. Platform #614 and the list of loan approvals.

## Decisions

- A waiver is asked for from the loan's More actions. It is one part (penalties, interest or fees), an amount and the reason. What was borrowed is never waived, and the page says so.
- Only parts that are owed, and that nobody asked about already, are offered. With none left the page says why instead of showing a form.
- Interest has up to six decimals and a waiver is in whole cents, so what is owed is rounded down, never up.
- The request has its own page: what is owed today, what goes and what stays, then the reason. Approve is left out when less is owed than was asked for.
- Approving books at once and can't be undone, so it needs the loan's branch selected and the question says so. It goes up to the approver's own limit, which no read tells beforehand (LG-13).
- A loan lists its waivers on a tab.
- The Approvals page lists waivers, product rules, approval rules, insiders (new, and the end of one) and core capital, without what the reader asked for. Loans themselves are decided under Applications, and offsets where their request is.
- Home counts what waits, as it does for the other modules.

## Tasks

- [x] The rules of a waiver, its form, actions and pages, with their tests.
- [x] The approvals list, its menu item and the count on Home.
- [x] The fake API's rules for waivers, and one helper for both lists of approvals.
- [x] The browser specs.

## Review focus

- The member pays the penalty while the request waits: nothing can be approved, and the page says to ask again for less.
- The approver has no limit, or a lower one: the refusal says who can approve it.
- All branches is selected: the page names the branch to select, and Reject still works.
- Two people ask for the same part at once: the second is told.

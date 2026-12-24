# Platform drift, slice 4a: surplus appropriation, list, record and decisions

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a reader can list and open surplus appropriations, a maker can submit or cancel a draft, an approver can post or reject one, and a third person can reverse it.

**Architecture:** a module of its own (`modules/accounting/appropriations`) in the shape of the opening balances: contract, service, rules, failures and one transition action. The record's next steps come from one function, `appropriationNextSteps`. Slice 4b adds the form that creates and edits a draft.

**Spec:** [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210) (closed, kept for reference), slice 4. Platform source: `SurplusAppropriationController` and `accounting.application.appropriation` at `d157449`.

## Rules

- A draft is its maker's alone. The maker and the submitter never approve or reject. The maker, the submitter and the approver never reverse. The page says who must act instead of showing an action the platform refuses.
- Reversing needs `journal.reverse` with its views and `appropriation.view`. The journal's own reversal refuses an `APPROPRIATION` journal, so its page links to the appropriation.
- Submit and approve take no row version, so the action reads the record again and refuses a newer one, while it still waits for that act.
- A rejection makes it a draft again and the platform keeps who rejected it, also after it is submitted again. The page then says "Last rejected by", never "Approved by".
- The minimum reserve transfer comes from the regulatory pack. No seeded pack holds it, so today the platform refuses every submission, and the page says why.
- The platform names the journal only in the approve answer; the record looks it up again within a bound (AG-62).

## Tasks

- [x] Task 1: contract, query and service.
- [x] Task 2: rules, refusal sentences and the transition action.
- [x] Task 3: the list and the record.
- [x] Task 4: the navigation, the approvals page and the journal's link back.
- [x] Task 5: fake API with its contract spec, and the browser spec with axe.
- [x] Task 6: gap log and AGENTS; `pnpm check` and the full e2e suite; screenshots.

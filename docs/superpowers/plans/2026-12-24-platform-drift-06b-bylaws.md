# Platform drift, slice 6b: by-laws

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an institution can record its by-laws, change them with a second person's approval, and see which version applied when.

**Architecture:** a module and three pages under administration, in the shape of the authority limits: a paginated list, a record that holds the decisions, and a form that proposes a whole version.

**Spec:** slice 6 of [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210). Platform source: `BylawPolicyController`, `BylawPolicyService`, `BylawPolicyDecisions` and `BylawParameterCatalog` at `d157449` (#534, ADR 0062 D6).

## Rules

- `bylaw.view`, `bylaw.propose` and `bylaw.approve` count tenant-wide only: by-laws carry no branch.
- A version states all four values. The fee is a decimal string in the functional currency, in its minor units; the notice is 0 to 365 days; the dormancy is 1 to 120 months; at least one member type is allowed.
- The form opens on the approved version's values. With none approved it opens empty: a by-law value is never guessed.
- The start is from the business date to one year after it, and after the approved version's start. The platform checks it at the proposal and again at the approval; the page names the refusal.
- One version may be pending. The form page links to it instead of offering a form that would be refused.
- The proposer never decides, and only the proposer withdraws.
- The change history names by-laws as an entity type.

## Out of scope

- The member register, which reads these by-laws (slice 7).

## Tasks

- [x] Task 1: the contract, the query, the rules and the actions, with every refusal named.
- [x] Task 2: the list, the record with its decisions, the form and the navigation entry.
- [x] Task 3: fake API routes with their contract spec, and the browser spec with axe.
- [x] Task 4: README; the full e2e suite; screenshots.

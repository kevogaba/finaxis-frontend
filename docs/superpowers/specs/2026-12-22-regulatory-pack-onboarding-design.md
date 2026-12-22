# Regulatory pack at institution onboarding (design)

Status: **approved** by the owner (2026-12-22) with approach B. Slice 1 of 4 catching the frontend up with platform
epic kevogaba/finaxis-platform#501.

## Intent

The platform now refuses to submit or approve an institution with no regulatory pack
(`409 regulatory.binding_required`), and this UI never sends one. So an institution drafted here
cannot go live. Platform staff need to choose the pack, see it, and understand a refusal. This comes
from reading the platform's code and API docs; it has not been reproduced against a running backend.

## The series (agreed)

1. Onboarding (this document).
2. SACCO controls: regulatory profile (showing supported languages, no translation), authority
   limits, business calendar closures and holidays, configuration change log, the above-limit
   refusal on journal approval and reversal.
3. Platform operations: pack changes for an institution, market holidays.
4. Platform specialist: pack versions, data-key rotation.

Accounting changes outside the epic (year-end close, realised FX) are a separate pass.

## Goals

- A pack is chosen while drafting, and can be added or changed while amending.
- The institution record shows its pack.
- Every pack and market refusal says what to do.

Non-goals: changing the pack of an approved institution, and binding an existing unbound one (both
slice 3). No platform changes. No country or pack code is hard-coded in the frontend.

## Approaches

|     | Approach                                                                                 | Trade-off                                                   |
| --- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| A   | The page reads the active packs once; the wizard shows those matching the chosen country | Simple, no request on country change; one bounded read      |
| B   | Fetch packs from a server action each time the country changes                           | Always fresh; adds loading and failure states for four rows |
| C   | Hard-code the pack codes                                                                 | No read or permission; goes stale when a pack is added      |

## Design

**Pack read.** A read-only Server Action returns one country's packs
(`GET /api/v1/platform/regulatory-packs?market_code=XX&status=ACTIVE&size=100`). It is called from
the Country field's change handler; stale answers are ignored and good answers cached per country.
Next runs Server Actions one at a time, so a slow read delays the next one and the save: the price
of approach B. It does not use `runServerAction` (which refreshes the page) or `load()` (which would
redirect and lose the typed form). Amend loads the stored country's packs on the server.

**Wizard, Institution step.** "Regulatory pack" follows Country, options `name (code)`. A country
change clears it; returning to the stored country restores the stored pack. The review shows it.

| Pack list                                 | Continue                                     |
| ----------------------------------------- | -------------------------------------------- |
| no country chosen                         | only Country's own error                     |
| loading                                   | field error "Packs are still loading"        |
| loaded, some                              | pack required                                |
| loaded, none                              | blocked: no pack for this country            |
| no `regulatory_pack.view`, or read failed | optional, with a note; Retry after a failure |

"Required" is this UI's rule; the platform requires a pack only at submission. Amend sends the pack
only when it changed (`null` means unchanged, so a pack cannot be cleared).

**Amend cases the platform forces.** It re-checks the pending pack on every amend.

- A retired stored pack blocks every amend: shown as an error, a replacement required.
- Without pack access, a draft with a pack cannot change country.
- Only the person who requested the pending binding can change the pack, and the record does not
  name them: the refusal says the person who chose the pack has to change it.

**Record.** "Regulatory pack": name and code (read by country without the status filter, so a
retired pack keeps its name), else the code; "Not set" on a draft, "No pack in force" otherwise.
On a draft with no pack, Submit is disabled with the reason.

**Refusals.** Messages live in `lib/api/problem.ts`; the draft actions add the field.

| Code (`regulatory.` prefix)                      | Message says                                                                                                                  | Field   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------- |
| `market_not_deployed`                            | This deployment doesn't serve that country                                                                                    | Country |
| `binding_pack_not_found`, `binding_pack_retired` | The pack is no longer available; choose another                                                                               | Pack    |
| `binding_market_mismatch`                        | The pack belongs to another country                                                                                           | Pack    |
| `binding_pack_change_not_requester`              | The person who chose the pack has to change it                                                                                | Pack    |
| `binding_pending_exists`, `binding_stale`        | Changed elsewhere; refresh                                                                                                    | none    |
| `binding_required`                               | This institution has no regulatory pack: amend a draft to add one, or return a pending one for changes so a pack can be added | none    |
| `binding_checker_is_requester`                   | You chose this regulatory pack, so someone else must decide                                                                   | none    |
| `binding_tenant_not_operating`                   | The institution's status doesn't allow this                                                                                   | none    |

**Data.** The tenant detail schema gains `regulatory_pack_code` (nullable, always sent); create and
amend bodies gain it. The pack read is recorded in `AGENTS.md` as a named paging exception and as a
read done through a Server Action.

**Testing.** Unit tests for schemas, rules and actions; component tests for the field and the
disabled Submit; the fake API gains the pack list, the pack on drafts and the submit and approve
refusals; e2e covers draft, submit and approve with a pack, with the accessibility scan.

## Left to the builder

File layout inside `modules/platform-administration`, exact copy, and test cases.

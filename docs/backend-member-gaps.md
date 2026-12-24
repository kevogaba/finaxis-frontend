# Backend member gaps

What the Members workspace needs and the platform's member API does not give, found while designing the
module on 2026-12-24. The frontend does **not** change the backend: each gap is handled in the UI and
listed here so that it can be raised in the platform repository.

- **Evidence:** `kevogaba/finaxis-platform` `main` @ `647a9e9`, and the open pull requests 775 (`b20c99f`) and 776 (`32fe2d1`),
  by reading every member, employer, signatory and message template route, ADR 0062, and the open issues of the member epic (530). No live probes.
- Entries are `MG-n`, **Open** until the platform closes them. Priorities: P1 blocks an honest screen,
  P2 has a workaround, P3 is a convenience. Re-verify before each chunk.
- **No issue has been opened for any of these.** The owner decides which are.
- The backend team's version, with a "done when" list per gap: <https://claude.ai/artifact/9u3B4iyRcGctuyeTWtTThz>.
- Companion: [`superpowers/specs/2026-12-24-members-module-design.md`](superpowers/specs/2026-12-24-members-module-design.md).

## What `main` serves today

At `647a9e9` `main` has 19 membership routes and eight of the twelve gaps. MG-6, MG-7 and MG-11 belong to pull
request 775 and MG-12 to 776, neither merged.

| Area                                    | Routes on `main`                                      | Gaps on `main`                      |
| --------------------------------------- | ----------------------------------------------------- | ----------------------------------- |
| Register and applications               | Capture, amend, list, search and read (5)             | MG-1, MG-2, MG-3, MG-4, MG-5, MG-10 |
| Identity numbers                        | Replace and read (2)                                  | MG-8                                |
| Next of kin, nominees and beneficiaries | Replace and read (2)                                  | MG-8                                |
| Identity checks                         | Record and list (2)                                   | None                                |
| By-laws                                 | List, read, propose, approve, reject and withdraw (6) | None of its own; see MG-1           |
| Message templates                       | List and save (2)                                     | MG-9                                |

No route on `main` moves a member out of `DRAFT`: submission arrives with issue 543, so identity checks, which
need a submitted member, cannot be used until then.

## MG-1. An officer cannot see what an application still needs (P1, Open)

**Gap.** What must be present depends on the institution's regulatory pack (identity numbers, documents,
tax number, languages) and its by-laws (member types). Those are readable only under
`regulatory_policy.view` and `bylaw.view`, which only administrators hold by default. An officer with
`member.capture` would learn what is missing only when a submission is refused.

**Frontend handling.** The section list says "Added" or "Not started" and claims no requirement beyond
the platform's fixed rules. A language that is not supported is refused on save and named. On `main` the
by-laws' member types are not checked at all when an individual is captured; pull request 776 adds the check.
**Ask.** Two reads under `member.capture`: the choices for a new application (allowed member types and
supported languages), and a draft's readiness (each unmet requirement as a code, from the same check
submission runs). Best built with issue 543, which writes that check.

## MG-2. A member does not say who captured it (P2, Open)

**Gap.** Only the author may edit a draft, but `GET /members/{id}` has no author.

**Frontend handling.** `GET /members/{id}/identifiers` answers `masked: false` to exactly a draft's
author, so that is used, at the cost of a second read. **Ask.** `created_by` on the member, as other
maker-checker records have; later also who submitted and who decided.

## MG-3. A draft cannot be withdrawn (P1, Open)

**Gap.** ADR 0062's lifecycle has `DRAFT` to `WITHDRAWN` and `APPROVED` to `WITHDRAWN`, but there is no
route, and issue 543's scope names submit, return, reject, approve and admit, not withdraw. A mistaken or
abandoned draft, with its personal data, stays for good. Only its author may change it, so one whose author has left is stranded too.

**Frontend handling.** No action is shown. **Ask.** Add both withdrawals to issue 543.

## MG-4. No history of a member (P2, Open)

**Gap.** Every transition is logged, but nothing serves the log.

**Frontend handling.** No Activity tab. **Ask.** A paginated read of a member's transitions under
`member.view`: from, to, when, by whom and the reason.

## MG-5. The member list has two filters (P3, Open)

**Gap.** `GET /members` takes one status and one branch. An officer cannot list their own drafts or one
member type, and a row has no date, so a queue cannot show what has waited longest. The search has no member type filter, so choosing a signatory, who must be an individual, also returns groups and companies.

**Frontend handling.** One tab per status, ordered by name. **Ask.** `member_type` and
`captured_by_me` filters, and the captured and submitted dates on the row, with oldest first for the
queues.

## MG-6. An employer proposal cannot be withdrawn (P2, Open, pull request 775)

**Gap.** One proposal waits at a time and only another person may decide it, so a typing mistake blocks
the employer until someone rejects it.

**Frontend handling.** The record says who can act. **Ask.** A withdrawal by the proposer, as by-laws,
exchange rates and authority limits have.

## MG-7. Employers cannot be searched by name (P3, Open, pull request 775)

**Gap.** The list filters by status only and is ordered by code, so choosing a member's employer from a
long register means paging.

**Frontend handling.** The employment form's picker holds one page of 100 active employers and says so
when there are more. **Ask.** A name or code filter. An employer is not a person, so a query parameter
is fine.

## MG-8. A refusal about one entry of a set does not say which (P3, Open)

**Gap.** Identity numbers and related parties are saved as whole sets (up to 6 and 20). A refusal such as
`member.guardian_required` or `member.identifier_invalid` carries a code and a sentence, never the entry,
because it must not repeat a name or a value. Employments (775) and signatories (776) are refused the same way.

**Frontend handling.** The form checks the same rules first and marks the field; a refusal that still
comes back is shown for the whole form. **Ask.** The entry's position in the request, or the identifier's
type, as a structured property. Neither is personal data.

## MG-9. Message templates publish no placeholders and take no version (P2, Open)

**Gap.** Each message accepts a closed set of `{placeholder}` names, and one requires `{code}`, but no
route returns them and a wrong one is a 422. The save takes no `row_version`, though the read returns one,
so the second of two people editing silently replaces the first's text.

**Frontend handling.** A copy of the catalogue pinned by a test, and a re-read before the save that
refuses a changed template (a small window remains). **Ask.** The placeholders on the read, and an
optional `row_version` on the save.

## MG-10. Member rows carry only the branch's id (P3, Open)

**Gap.** The list, search and record return `home_branch_id`. A reader with `member.view` but not
`branch.view` cannot look its name up. The employments read in 775 returns only `employer_id`, with the same limit without `employer.view`.

**Frontend handling.** The profile's own branches are used first, then a short id. **Ask.** The home branch's code and name beside its id, and the employer's on an employment.

## MG-11. Changes to an employer wait unseen (P2, Open, pull request 775)

**Gap.** `GET /employers?status=PENDING_APPROVAL` lists new registrations only. A change, deactivation or
reactivation leaves the employer `ACTIVE` or `INACTIVE`, and the list filters by that status alone, so a
second person can find those only by reading every page.

**Frontend handling.** Each row that has a proposal says so, and the list says that waiting changes are not
filtered. **Ask.** A `pending=true` filter that covers all four proposals.

## MG-12. A person's record does not show whom they sign for (P3, Open, pull request 776)

**Gap.** `GET /members/{id}/signatories` lists a group's signatories; nothing answers the reverse. When a
person is suspended or leaves, staff cannot see which groups lost a signatory.

**Frontend handling.** Not shown. **Ask.** A paginated read of the members a person signs for, with the role.

## Not built yet: what the open issues do not mention

These are not gaps: the routes do not exist. Each chunk that waits for one checks this list first.

| Platform issue                  | What the screens need                                                             |
| ------------------------------- | --------------------------------------------------------------------------------- |
| 543, review and admission       | View an uploaded document as a reviewer; replace or remove one on a draft         |
| 544, entrance fee               | The fee in force, readable by whoever admits, and the journal it posted           |
| 542, consent and requests       | A member's current consents; download of an access request's export               |
| 545, changes to a member        | The waiting change with its old and new values, masked; withdrawal by its author  |
| 546, KYC refresh                | A member's standing and next due date; a list of reviews due                      |
| 547, dormancy, suspension, exit | An exit's notice end date; a list of suspensions and exits waiting for a decision |
| 548, guarantors                 | A member's acknowledgements with their expiry; resend and cancel                  |
| 549, import                     | Download of the dry-run report; withdrawal of a batch by its author               |

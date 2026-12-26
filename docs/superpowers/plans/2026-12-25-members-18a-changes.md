# Members 18a: see the changes to a member, and decide on them

**Goal:** a second person finds what was proposed to change on a member's record, sees it beside what is there now, and approves or rejects it.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform at `ab99835`: `MemberChangeController.kt`,
`MemberChangeApprovalService.kt`, `MemberChangeChecks.kt`, `MemberChangeDiff.kt`.

## Decisions

- Chunk 18 is three pull requests: this one, then the forms whose values everybody sees (18b), then those with hidden values (18c, MG-21).
- **Changes** is a queue beside Applications, on what waits, with a filter for the rest. A change has a page of its own under the member:
  it is too long for a dialog, and it is what two people talk about.
- A section's table has one row for each thing that differs, "Now" and "Becomes", and counts what stays. A removed entry reads "Removed": the
  platform replaces whole sets, so an entry left out by mistake must be seen.
- Approve asks for each new number again, read from its document. The platform doesn't say which one is wrong, so with several the dialog
  asks to read each again.
- A change that lacks a file has no Approve button. The page names the file, and that its proposer adds it. The platform says so only when it
  refuses (MG-23). What the regulations ask can't be known before.
- The record's Changes tab shows only once somebody is admitted. While a change waits, the header says so.
- Nobody is named by the platform (MG-22), so people read as elsewhere: "You", a name, or the start of an id.

## Tasks

- [x] `modules/members/changes`: contract, rules, query, service, actions, tables, the actions bar.
- [x] The queue, the record's tab, the change's page, the file route, the navigation item.
- [x] The fake API's changes (`routes/member-changes.mts`) and the scenario `members-changes`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Who proposed a change never sees Approve or Reject, and nobody else sees Withdraw.
- A move needs the right at both branches.
- What was typed in Approve stays after a mismatch, and never reaches a URL.

# Members 11: joint, group and corporate members

**Goal:** start and fill in an application for a joint account, a group or a company, beside the one for a person.

**Architecture:** no new pages. The start form asks for the type first and then for a person's names or one name; the record, its tabs, "What is needed" and the edit pages follow the member's type.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (Start an application; The record); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Member kinds". Platform at `8161a2e` (platform pull request 776).

## Rules

- **Types offered.** The ones the by-laws in force admit, for a reader who holds `bylaw.view`; all four for anyone else, and when the newest approved by-laws have not started yet or no business date can be read to tell. With no by-laws only an individual can apply. One type is no choice, so the field is left out.
- **Names.** A person has first, middle and last names. The others have one name of at most 200 characters, and the platform refuses the wrong kind of name.
- **The type never changes** once an application is started, so no edit page shows it.
- **Identity by type.** A person: everything but a registration number. A joint member: an email address only. A group or a company: registration number, tax number, phone and email.
- **What is needed.** Personal details and Employment are a person's only. A joint member's contact is optional. A group or a company has no next of kin section, and no tab for it either, unless somebody is recorded.
- **Not yet here:** who signs (chunk 12), and the identity numbers the platform requires at submission.

## Tasks

- [x] Schemas, wire and actions for one name; the types offered; identity fields by type. Tests first.
- [x] Fake API: the by-laws' types at capture, `name`, and the refusals.
- [x] Start form, name page, identity page, record tabs and sections.
- [x] Browser tests in `e2e/members-kinds.spec.ts`.
- [x] Contract document, plan index. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- Editing the address of a group must send its name back, or the platform refuses the save.
- Switching the type after typing a name: only the names of the chosen type are checked and sent.
- By-laws that leave out individuals: the form must not start on a type it cannot save.

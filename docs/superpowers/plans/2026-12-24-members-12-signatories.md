# Members 12: signatories and the signing rule

**Goal:** record who signs for a joint account, a group or a company, how many of them have to, and show a person whom they sign for.

**Architecture:** the record of a member who is not one person gets a "Signatories" tab (the rule, and a table), and a person's gets "Signs for" (paged). The author of a draft adds a signatory, changes a role and changes the rule on three small pages of their own. The platform replaces the rule and everybody together, so each form carries the rest as the page read it.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (The record); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "signatories" and "mandates". Platform at `8161a2e` (platform pull request 776).

## Rules

- **Finding a person** is a search by name or member number on the form itself, by the register's own search action. Only individuals are offered, and the platform decides again. The search text is never in the address (decision D3).
- **The rule** is asked with the first signatory, because the platform takes no signatory without one, and has its own page after that.
- **Who counts.** Only an active or dormant member can sign now. A draft can be chosen, and the page says how many of those needed can sign.
- **A signatory of a branch the reader can't view** has no name or number: "A member of another branch", with their role, so that two of them can be told apart.
- **"Signs for"** is a person's tab only, and says so when the reader sees some branches only.
- **What is needed** has "Signatories" for these members: not started, to finish while too few can sign, then added.
- **Not yet here:** changes to an admitted member (platform issue 545), and the signatories' standing (issue 546).

## Tasks

- [x] Contract, rules, reads, schemas, wire and actions. Tests first.
- [x] Fake API: the two reads, the write and its refusals; two seeded sets.
- [x] Tabs, edit pages, sections.
- [x] Browser tests in `e2e/members-signatories.spec.ts`.
- [x] Contract document, plan index. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- A signatory who has been erased or is no longer eligible makes every later save fail, without a name: the message must say what to do.
- Searching again must let go of the person chosen before.
- Enter in the search field searches; it must not send the form.

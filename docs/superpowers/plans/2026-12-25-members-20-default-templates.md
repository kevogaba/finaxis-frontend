# Members 20: the platform's default message templates

**Goal:** a platform administrator reads and rewrites the wording that every institution without its own sends.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (D4). Platform at `ab99835`:
`PlatformNotificationTemplateController.kt`, `DefaultNotificationTemplateService.kt`, `V91`.

## Decisions

- **Message templates** in Platform administration: a list, a message's page and its edit form, as an institution has them. The pages share the
  institution's module, and `MessageSet` (`own` or `defaults`) picks the addresses, the code and the words.
- The list has no Wording column, since every row is the platform's, and the form has no switch, since a default can't be turned off.
- The edit page says that the change reaches every institution without its own wording at once. No second person is asked, as the platform
  asks for none.
- The version read is always sent, so a default changed since is refused with the same words and the same reload link.

## Tasks

- [x] `MessageSet` through the query, service, action, form, table and message page.
- [x] The three pages, the navigation item and the loading state.
- [x] The fake API's `GET` and `PUT` of the defaults, and the scenarios `default-templates` and `default-templates-read-only`.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An institution's own pages are unchanged.
- A reader without the manage code sees no Edit, and a direct visit to the form is refused.

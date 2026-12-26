# Members G2: message templates by the platform's rules

**Goal:** the wording form uses the placeholders and the version the platform now answers (MG-9), not a copy and a second read.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`. Platform at `a3dd670`: `NotificationTemplateService.put`,
`NotificationTemplateApiDtos.kt`.

## Decisions

- **Placeholders** come with each text. `message-catalogue.ts` keeps what a message is called and what a placeholder means, and a
  placeholder it doesn't know is listed without a meaning. A message it doesn't know can now be written too.
- **Version:** a save sends the `row_version` it replaces, and 409 `notification.template_stale` offers the reload.
- **First wording:** the platform overwrites when no version is sent, and refuses one when there is no wording. So a first save still
  reads the text again and stops when somebody else has written one.
- **The action** checks lengths and control characters. A placeholder is checked by the form, and by the platform.

## Tasks

- [x] Contract, form rules, action and form with their tests; the fake API's fields and version check.
- [x] API contract, design, README.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- Two people writing a first wording at once: the second must not replace the first unseen.

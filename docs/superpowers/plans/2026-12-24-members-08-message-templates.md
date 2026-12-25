# Members 08: message templates

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an administrator reads the texts of the messages the platform sends to applicants and members, and replaces any of them with the institution's own.

**Architecture:** a section of Administration, as By-laws is: a paginated, filtered list, a page for one message (event, channel and language) showing the institution's text and the platform's, and its edit page. The module holds its own copy of the platform's catalogue of events and placeholders.

**Tech stack:** Next.js 16 App Router, React Hook Form with zod, MUI v9, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` ("Screens", D4, "Forms"). Platform source at `647a9e9`: `NotificationTemplateController`, `NotificationTemplateService`, `NotificationCatalog.kt`, `V80`.

## Global constraints

- Reads need `notification_template.view` and a save `notification_template.manage`, both tenant-wide. One person saves; there is no approval.
- An email has a subject of one line and 200 characters, and a text of 4,000; an SMS has a text of 480 and no subject. The confirmation code is an SMS only and must hold `{code}`.
- The platform checks no version (MG-9): the save reads the text again and refuses when its `row_version` moved, unless what is stored is already what it saves.
- An event the catalogue doesn't know shows by its code and can't be edited.
- One commit: `feat(administration): read and reword the messages to members`.

## Review focus

- A form's line breaks arrive at the server as CRLF, which the platform refuses.
- A retry after a lost answer: the text moved because the first attempt saved it.
- A brace in ordinary text, a doubled brace, a placeholder in the subject.
- Switching a text off after the pack has dropped its language.
- Two browser tabs on the same message.

### Task 1: the contract and the fake API

- [ ] Failing spec `e2e/fake-api-message-templates.spec.ts`, then `e2e/fake-api/routes/message-templates.mts` with `V80`'s 46 texts, and the `message-templates` scenarios.

### Task 2: the catalogue, the rules and the save

- [ ] In `modules/administration/message-templates/`, each with its test: `message-catalogue.ts`, `message-template-form-rules.ts`, `message-template-query.ts`, `message-template-rules.ts`, `message-template-contract.ts`, `message-template-service.ts`, `message-template-actions.ts`.

### Task 3: the pages

- [ ] `/admin/message-templates`, `/admin/message-templates/[eventCode]/[channel]/[language]` and its `/edit`, the form with its test, and the navigation item after By-laws.

### Task 4: browser tests, words and gates

- [ ] `e2e/message-templates.spec.ts`: the list and its filters, rewriting and switching off, two tabs, an unsupported language, no permission, the axe and 375 px matrix.
- [ ] Contract, README, index link, `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.

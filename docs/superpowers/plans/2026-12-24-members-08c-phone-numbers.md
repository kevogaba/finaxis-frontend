# Members 08c: phone numbers as E.164

**Goal:** every phone input in the app takes a number as people dial it, checks that its country could issue it, and sends E.164 (owner, 2026-12-24).

**Architecture:** `lib/phone.ts` wraps `libphonenumber-js`, the port of the library the platform uses. `PhoneField` is the one phone input: a country code beside a number. The form's value is E.164, or the unfinished text, which no check takes for a number.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`; the platform's `IdentifierNormalisation.phone` and `^\+[1-9]\d{1,14}$` at `8161a2e`.

## Decisions

- `libphonenumber-js` with our own MUI field, not `intl-tel-input` (its own widget and CSS) or `mui-tel-input` (flags from an outside server, a menu without search). AGENTS.md allows MUI only.
- A number that is entered must be valid (length and range). A search takes any possible one, because the platform checks length alone and may hold it.
- The country starts on the institution's. In the tenant wizard it is the country chosen on the first step. The platform's Edit profile assumes none, because the person may belong to several institutions.
- A related party's contact stays one free text. What looks like a phone number is checked and sent as E.164; an email or postal address is left alone. People already stored are not changed until they are edited.
- Edit profile leaves a stored phone alone when it wasn't touched, so an old one stops no other change.

## Tasks

- [ ] `lib/phone.ts`, `components/data-display/phone-field.tsx`, `getOrganisationCountry` in `lib/api/lookups.ts`.
- [ ] Invite user; platform Edit profile; the tenant wizard's administrator.
- [ ] A member's identity and contacts; Find a member; next of kin, nominee, beneficiary and guardian contacts.
- [ ] ESLint refuses `type="tel"` in pages and modules. `docs/ui-patterns.md`, `AGENTS.md`, `README.md`, MG-18 and MG-19.
- [ ] `pnpm check`, `pnpm test:e2e`, screenshots, one commit, draft pull request.

## Review focus

- A number typed with another country's `+` code changes the country; a half-typed one is never sent as the institution's.
- What was typed stays in the field when a save is refused.
- Visiting the field changes nothing, so no unsaved-changes question appears.

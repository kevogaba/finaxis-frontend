# Members G4: what an application still needs

**Goal:** the author sees everything the platform still asks for, on the section where it is put right (MG-1), and the start form offers
what the platform accepts.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md`, "The record". Platform at `a3dd670`:
`MemberApplicationRequirements.kt`, `MemberApplicationQueryService.kt`.

## Decisions

- The platform's list replaces the design's own rule for "what is next". The rule stays for when the read fails.
- Requirements read as one sentence a section: what is missing first, then what is wrong. A code without words says that something is needed,
  and is never shown.
- No country's or pack's rule is in the app. Where the pack states no KYC keys, which is every seeded pack today, the page says that more may
  be needed and why.
- Consent becomes a section. Somebody who can't record it gets no button, and their main button goes past it.
- The by-laws and regulatory profile reads of the start form go: `capture-options` needs `member.capture` alone. An address starts in the
  institution's own country (`getOrganisationCountry`), which is the pack's.

## Tasks

- [x] `readiness-contract.ts`, `readiness-rules.ts` and their tests.
- [x] `readDraftProgress` for the record's header and Overview; `DraftSections` shows needs, notes and the caveat.
- [x] `getCaptureOptions` for the start form and the languages.
- [x] The fake API's two reads (`member-applications.mts`), and scenarios with a complete draft and without KYC rules.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- An empty list with a blocked source must never read as complete.
- A reader without `member.capture` at the branch causes no readiness read.

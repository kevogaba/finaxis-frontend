# Payments 18: differences

**Goal:** a person sees what the statements and the books don't agree on, and says what each one was.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, "Build order" 5. Platform #579 (V121), which is merged. Finding a
receipt or a payout by its number needs the platform additions of this work.

## Decisions

- Differences is a tab of Statements, for the same readers. It opens on what is still to settle, the oldest first.
- One form asks "What is it" and offers only the answers the platform takes for that difference, less those whose record the reader can't
  look up. A receipt, a payout and a journal are named by number; a payment file is chosen among those of the same amount.
- Settling moves no money, and the page says so. A bank charge is settled by the number of the journal that records it.
- The platform refuses whoever had a part in the money. The page can't know that beforehand, so the form says who may settle it and a
  refusal says what the reader did.
- A movement that has not arrived is settled by its arrival, never here. Naming a movement for a line comes with the bank movements.

## Tasks

- [x] Contract, query, rules, form, service, Server Action, and their tests.
- [x] The tab, the record, the link from a statement, and the menu.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- What the bank wrote may name a person: it is shown on the page only, never in an address.
- A typed number is looked up on submit, and nothing is written when it finds nothing.

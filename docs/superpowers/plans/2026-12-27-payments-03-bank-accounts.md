# Payments 3: bank accounts and floats

**Goal:** an institution records the bank accounts, mobile money floats and cheque clearing accounts it moves money through. A
second person approves each before any money can be recorded on it.

**Spec:** `docs/superpowers/specs/2026-12-27-payments-module-design.md`, boards 1.2 and 1.3. Platform #568 (V113),
`SettlementAccountController`, `SettlementAccountChecks`, `SettlementAccountSwitch`.

## Decisions

- The menu keeps one item, "Accounts and layouts", with a tab for each. `/payments` opens on the accounts.
- The ledger account isn't chosen: it is the "Settlement" account of the mapping set, so each bank account or float needs a set of
  its own. The form says so, and a set whose account is taken sends the person back to that field.
- `proposalActs` says what a person may do to a proposal. The later payments approvals use it too.
- An approved account's kind, branch, number and mapping set never change; its name, layouts and limits change at once, without a
  second person, because they never say where money is booked.
- No balance, last statement or full account number: PG-3 to PG-5.

## Tasks

- [x] Contract, form rules, service, Server Actions, and their tests.
- [x] The two tabs under one header, the list, the record with its decisions, the wizard and the settings form.
- [x] The fake API and the specs.
- [x] `pnpm check`, `pnpm test:e2e`, one commit, screenshots.

## Review focus

- The proposer never decides while the second person is on, and is told why.
- A refusal by the platform names the field it is about on the form, and never on a dialog that lacks it.
- The account number never appears unmasked after it is sent.

# Deciding on an import

**Goal:** a second person approves or rejects a file of members, and whoever uploaded it can take it back.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Imports from an older system".

## Decisions

1. **Approve, Reject and Withdraw** are the import's header actions, each with a dialog. None is shown to who can't use it.
2. **Approving** says how many members it adds, how many of them then need a KYC review, that it is all of them or none, and that it can't
   be undone. The page then updates by itself until they are in.
3. **Who uploaded the file** is told that somebody else decides, unless the institution turned `require_maker_checker_for_member_import` off.
   Where that setting can't be read, the actions are offered and the platform's refusal explains (MG-26).
4. **Withdrawing** is for the uploader alone, at any time before the import is closed. That includes an approved one that wasn't applied yet.
5. **The file goes** when an import is rejected or withdrawn, and the dialogs say so.

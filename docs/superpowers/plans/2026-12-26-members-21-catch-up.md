# Members catch-up with the platform at `69e98b8`

**Goal:** what changed in the platform for screens that already exist, before the new ones are built.

**Decisions** (owner, 2026-12-26): build for what is merged now; exits get their own page and status changes are a tab under Changes;
guarantor agreements wait for loans, but whether a member may guarantee goes in; the platform should send people's names (MG-22).

## What changes

1. **An imported member's numbers are checked** on Identity and contacts, by anybody but who uploaded or approved the import. No other
   member in the society has a number still to be checked, so an open number is what says it (MG-24). `verifiesImported` in
   `modules/members/applications/acts.ts`; the page reads the switch only where the reader is who uploaded.
2. **Refusals:** `member.verification_not_open`, `member.identifier_already_verified`, `member.identifier_not_verified` on a KYC
   review, `member.verifier_is_maker` on a change.
3. **History** names an import; **Consent** shows the date on the paper form (`given_on`).
4. **Settings:** `member_exit_signed_request_required` is edited like the other switches. The six new second-person switches are
   listed; changing them is the next pull request, because the platform takes a request to turn one off.
5. **Messages:** `member.deceased.nominee`.
6. **Permissions:** the six new codes, in `auth/permission-views.ts` and the fake API's catalogue (153 codes).

## The rest of the round, one pull request each

2. Requests to turn a second-person switch off. 3. Suspend, lift and reactivate. 4. Exits: request, evidence, cancelling.
3. Exits: completion and the queue. 6. Import: upload, trial run, report. 7. Import: decide and withdraw.
4. Whether a member may guarantee.

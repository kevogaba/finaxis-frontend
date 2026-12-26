# How a member leaves: recording it, its evidence, and withdrawing it

**Goal:** an officer records that a member leaves (by choice, by death or by expulsion), adds what proves it, and withdraws it if they
stay. Completing an exit, and the page of every exit, come next.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Exits".

## Decisions

1. **An Exits tab on the record** holds the open exit first (why, when, its evidence, the requests to withdraw it), then every exit there
   was. The platform has no read of one exit, and a member has one open exit at most, so the newest is the one acted on.
2. **Recording** is a page of its own with one form: why they leave, then the one field that kind has. It says at once what saving does,
   because the member is leaving from that moment and is told so. It is reached from every tab's "More actions".
3. **Evidence** is one thing for each kind, so the card has one row and one button. The platform's `missing_evidence` says whether it is
   needed, because the institution can require a signed form.
4. **"Withdraw", not "cancel":** a dialog already has a Cancel button, and the exit's status reads Withdrawn.
5. **The dialog says what happens:** at once while the notice runs, and by somebody else after it. The platform decides; the page reads
   `days_remaining`.
6. **Who asked to withdraw** sees Approve only where the switch is off, or can't be read (MG-26).
7. **Every tab** says that the member is leaving, and when. The exit is read there only for an `EXITING` member (MG-25).

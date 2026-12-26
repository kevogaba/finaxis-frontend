# Whether a member can guarantee a loan

**Goal:** an officer sees on a member's record whether they can guarantee a loan, and why not.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Whether a member may guarantee".

## Decisions

1. **One line of the Standing card** on the Overview tab, "Can guarantee a loan", for every admitted member.
2. **Why not** names only what the card's Limits don't already say, such as that the member isn't a person.
3. **A failed read** shows its problem under the card's other facts, which stay.
4. **Asking a member to guarantee** (a text message or a signed form) waits for loans (owner decision, 2026-12-26).

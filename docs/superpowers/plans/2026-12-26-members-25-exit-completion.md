# Completing an exit, and the page of every exit

**Goal:** a second person completes a member's exit once nothing stands in the way, and officers see who is leaving, and who left.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Completing an exit, and the queue".

## Decisions

1. **Exits is a page of its own** in the Members menu (owner decision, 2026-12-26), after Changes. It lists the exits in one status, the first
   to take effect first, and can be narrowed to a reason or to the withdrawals that wait. Each links to the member's Exits tab, where it is
   acted on.
2. **What it still needs** is a card on the tab, one line for each thing, from the fields the platform answers. Where the platform says it is
   not ready but names nothing, a change to the member waits: that is the one thing it doesn't name.
3. **Complete exit** is offered only when `ready_to_complete` is true, and in red, because it can't be undone. The dialog says what it ends.
4. **Who recorded it** is told that somebody else completes it. Who added evidence is told by the refusal (MG-27).
5. **Nominees to call** stay on the tab after a death is completed. The platform shows a contact only to people who complete exits, and the
   page says so to everybody else.

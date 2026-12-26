# Suspending a member, and bringing them back

**Goal:** an officer asks to suspend a member, to lift a suspension or to reactivate a dormant member, and somebody else decides.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Suspend, lift and reactivate".

## Decisions

1. **The queue is a tab under Changes** (owner, 2026-12-26): `/members/changes` for what is recorded and `/members/changes/status` for
   statuses, with one header. Both filter by status, this one by what is asked too.
2. **The record has a Status changes tab** with every request, why it was asked for and why it was refused. The one that waits is
   decided from the header on that tab, as a KYC review is on its own.
3. **Asking** is on every tab's header, because an officer who has to suspend somebody opens the record, not the tab. A dialog takes the
   reason. One change applies to each status, so only that one is offered.
4. **While one waits,** every tab says so, and nothing else can be asked for (MG-25: the member does not say it, so the record reads the
   newest request). A failed read is shown on the tab and offers nothing.
5. **Who asked** sees Approve only where the institution switched the second person off, or where the switch can't be read (MG-26); the
   platform's refusal then explains.
6. **The member stays put while one waits:** the platform refuses an exit, and leaves them out of dormancy, until it is decided.

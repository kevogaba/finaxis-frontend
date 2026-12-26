# Turning a second-person check off

**Goal:** the six checks of platform ADR 0065 can be turned off by a request that somebody else approves, and turned on at once.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Requests to turn a second-person check off".

## Decisions

1. **Settings has two tabs**, Settings and Requests (`/admin/settings`, `/admin/settings/requests`), in one layout. A request has a page
   of its own, because that is where somebody decides on it.
2. **Which settings these are.** The platform does not mark them. Its keys all start with `require_maker_checker_for_`, and the three
   older ones (`MAKER_CHECKER_KEYS`) still change at once, so the rest are these (`isGuardedSwitch`). One added later needs no change.
   When the older three move over too (platform pull request 834), they leave that list.
3. **On the Settings tab** the switch of a check that is on sends a request, with a reason, and stays on. While one waits, the row links
   to it and has no switch, because the platform keeps one request for each check. A check that is off is turned on at once by a holder
   of `settings.update`. There is no Reset: it would only turn the check on.
4. **Who decides.** Approve and Reject are for a holder of `maker_checker_switch.disable` across the institution who did not ask.
   Withdraw is for who asked. The platform refuses an approval once who asked lost the permission; the refusal says to reject it.
5. **Names** come from the staff index, or a short id (MG-22), and "You" for the reader's own.

## Bounded read

The Settings tab reads the waiting requests in one page of 100. The platform keeps at most one for each check, so it is a lookup beside
the settings form (AGENTS.md, the third exception). The Requests tab is paginated.

# Settings on tabs

**Goal:** the settings page is one tab for each subject, so nobody scrolls past settings they didn't come for
(owner request, 2026-12-26).

**Tabs:** General (`/admin/settings`: the groups General, Business date and Audit, and the stored keys outside the
catalogue), Approvals (`/admin/settings/approvals`: every second-person check, the members' own included, as the
platform files them), Members (`/admin/settings/members`) and Requests (as before).

## Rulings

1. The tab says "Members", not "Membership": in this app a membership is a staff user's access (AGENTS.md).
2. `/admin/settings` stays the first tab, so every link to it still opens a page.
3. A group the platform adds later shows under General until it is given a tab (`TAB_OF_GROUP`), so none is hidden.
4. A tab reads beside the settings only what its rows show: the approved mapping sets on Members, the requests
   that wait on Approvals.

## Tasks

- [x] `settingsOf` and `SETTINGS_TABS` in `settings-rules.ts`, with their unit tests.
- [x] `SettingsTab`, its three pages and the layout's tabs.
- [x] Browser specs by tab, with the accessibility cases on each; README.

# Member record in grouped tabs

**Goal:** a member's record has five tabs in place of thirteen, so that nothing is hidden behind a sideways scroll.

**Decided by the owner (2026-12-26):** option A of the drawings: tabs, then the open tab's sections in a second row.

| Tab      | Sections                                                                                                               |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Overview | (one page)                                                                                                             |
| Profile  | Addresses, Identity and contacts, Employment (a person) or Signatories, Next of kin and nominees, Signs for (a person) |
| KYC      | Documents, KYC reviews (members only), Consent                                                                         |
| Changes  | Details, Status changes, Exits (members only)                                                                          |
| History  | (one page)                                                                                                             |

## Rulings

1. **Addresses stay.** Every section keeps its route, so links, bookmarks and the header's per-section actions work as before.
2. **MUI's navigation tabs, twice.** Both rows are `Tabs` of links in a named `nav`, scrollable, with `aria-current`: `page` on the open
   section, `true` on the tab that holds it. The second row is a pill row, so the two never look like one.
3. **A list on a phone.** Below `sm` the second row is a "Section" select, which asks before leaving unsaved changes like any link.
4. **A tab opens on its first section,** and never on the one last visited: the same click always gives the same page.
5. **Changes counts what waits:** a change, a status request and an open exit, from reads the layout already makes.
6. **"Details" and not "Changes"** for the first section of Changes, so that the two rows never have the same name. "See it under Changes"
   and "under Status changes" still name something on the page.
7. Room is left for one more tab, for a member's accounts, once shares, savings and loans exist.

`RecordTabs` stays one component: a tab with `sections` is a group. Every other record is unchanged.

# Home page after sign-in: design

Approved by the owner on 2026-12-25. Today everyone lands on Administration, whatever they can open.
Home greets the person, names their society and branch, and shows the modules they can open.

## What people see

- **Greeting:** "Welcome, Amina" (first word of the full name; "Welcome" when none is stored), then "You're working
  in **Kisumu branch** at **Mfano SACCO**." or "You're working across **all branches** of **Mfano SACCO**." Roles are
  never shown. The business day shows only to people allowed to see it.
- **Module cards**, small: three to a row on a desktop, one on a phone. An icon, a name and one line: the waiting
  work, or a short description. Planned for six modules and more.
- **The card opens its module. Only its arrow expands it**, to at most five quick links; with more pages, four and
  "All N pages". One card is open at a time and all start closed. They are two separate controls.
- **Hidden modules:** "Something missing? Your SACCO's administrator decides which modules you can open."
- **Platform administration** has its own card under "Outside this SACCO", for people who belong to the platform
  organisation, and stays in the module switcher.
- **No permissions:** "You're signed in. You just need permissions.", whom to ask, the email they sign in with, "Check
  again", and "Switch organisation or branch" when they have another.

## Where each person lands

`/start` decides after signing in and after switching organisation; `/home` always shows Home.

| Person                                     | Lands on          |
| ------------------------------------------ | ----------------- |
| Working in the platform organisation       | `/platform-admin` |
| Exactly one module, and no platform access | that module       |
| Everyone else, no modules included         | `/home`           |

## Who sees which module

| Module         | Card shown to a holder who can open                            | Opens                                  |
| -------------- | -------------------------------------------------------------- | -------------------------------------- |
| Members        | members, employers or data requests                            | the first of these lists they can read |
| Accounting     | any accounting page                                            | its Overview                           |
| Administration | any page besides Branches, Business date and Business calendar | its Overview                           |

Those three pages alone earn a card only when the holder has no other module, so nobody with a page to open is told they
have no permissions. The switcher shows Administration to anyone who can open one of its pages. Home has the
search box only with the Administration card, because search finds Administration records.

## Waiting work

| Module         | Line                   | Source                                                                        |
| -------------- | ---------------------- | ----------------------------------------------------------------------------- |
| Members        | "4 drafts you started" | `GET /members?status=DRAFT&captured_by_me=true&size=1`, `total_items`         |
| Accounting     | "2 approvals waiting"  | `GET /accounting/approvals/pending-count`, the types the Approvals page lists |
| Administration | "3 approvals waiting"  | the count the bell already reads                                              |

Each loads on its own. None waiting shows the description; a failed read says "Couldn't load waiting work" and the card
still opens.

## Approaches

1. **A Home page of its own, outside any module (chosen).** Belongs to no module and grows as modules are added; needs a
   shell without a side menu.
2. Turn Administration's Overview into Home. Fewest pages, but keeps Administration as everyone's front door.
3. Open the module switcher after sign-in. Reuses what exists, with no room for a greeting, waiting work or the
   no-permissions message.

## Left for later

Recently opened pages, remembering the open card, reordering cards.

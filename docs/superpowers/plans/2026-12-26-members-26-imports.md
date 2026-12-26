# Bringing members in from an older system: the file and its check

**Goal:** an officer uploads a file of members, and sees what is wrong with it before anybody is added.

**Contract:** `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "Imports from an older system".

Deciding on an import (approve, reject, withdraw) is the next plan.

## Decisions

1. **Imports is a page of the Members menu**, for the whole society only: every import, the newest first, filtered by status.
2. **Import members** is a page with the rules of the file, its layout to download, and one field. While another import is open the page
   says so and links to it, instead of a form the platform would refuse.
3. **The type is set by us.** Browsers name a CSV file by what is installed on the computer (Windows says Excel), and the platform takes
   `text/csv` alone. The file's name has to end in `.csv`.
4. **The record reads itself again** every 3 seconds while the platform checks the file or adds its members, and stops when it is done.
5. **What was found** is one row for each kind of finding and column, in words, with how many lines have it and the first eight. The whole
   report is a download. It holds line numbers and names of columns, never anything of the file.
6. **The member numbers:** the highest in the file is shown beside the next number a new member would get, because the platform continues
   from the highest one.

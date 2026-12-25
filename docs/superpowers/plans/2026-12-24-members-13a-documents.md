# Members 13a: documents of an application

**Goal:** keep a photo, a signature and copies of what was shown with an application, and let the people who may open them download them.

**Architecture:** a "Documents" tab on every record, a page to add one file and a page for what goes with it. An upload is a Server Action like every other write; it passes the file on as the whole body, which is how the platform takes it. A download goes through a same-origin route handler, so no token reaches the browser.

**Spec:** `docs/superpowers/specs/2026-12-24-members-module-design.md` (The record); `docs/superpowers/specs/2026-12-24-members-api-contract.md`, "documents". Platform at `8161a2e` (platform pull request 781).

## Rules

- **One file at a time**, because every upload moves the member's version. JPEG, PNG or PDF, at most 5 MB, checked on the page, again in the action, and by the platform, which also looks at the content.
- **Server Actions take bodies of up to 5.5 MB** (`next.config.ts`), up from 1 MB. It is one setting for the whole app.
- **A photo or a signature replaces the one before**, for good: the form says so. Of the other types there can be five, and a type that is full is not offered.
- **A registration certificate** is offered to a group or a company only. The platform doesn't limit it.
- **Payment reference.** The platform takes it only after the file, so saving a proof of payment leads to its details.
- **Valid until** is offered for an identity document, a registration certificate and a signing mandate.
- **Opening.** Anyone who sees the member can download the photo and the signature. The rest need `member_document.view` at the member's home branch, the person who added them included, and the platform records each opening.
- **A withheld payment reference** reads "Not shown to you": the platform answers the same as for none (MG-20).
- **What is needed** offers documents and never waits for them: nothing publishes which ones an institution requires.
- **Not yet here:** documents of an admitted member (platform issue 545), and a preview, since the platform doesn't say what kind of file a document is before it is opened (MG-20).

## Tasks

- [x] Contract, rules, reads, file checks and actions. Tests first.
- [x] The file as a request body, the size limit, and the download handler.
- [x] Fake API: list, upload, details, removal and content.
- [x] Tab, two pages, section.
- [x] Browser tests in `e2e/members-documents.spec.ts`.
- [x] Contract document, plan index. `pnpm check`, `pnpm test:e2e`, one commit, screenshots, draft pull request.

## Review focus

- A file near 5 MB: it must reach the platform through the action's own limit.
- A retry after a lost answer must send the same file under the same key.
- An edit of a payment reference must send the date back, or the platform clears it.

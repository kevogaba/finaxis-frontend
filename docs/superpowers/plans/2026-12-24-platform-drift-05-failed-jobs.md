# Platform drift, slice 5: failed background jobs

> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a platform operator can see the background jobs whose retries have ended, and run them again once the cause is fixed.

**Architecture:** a page and a module under platform administration, in the shape of market holidays: a server-paginated list whose rows open a reason dialog. The bulk rerun hands its count back through the action's result.

**Spec:** slice 5 of [the platform drift review](https://github.com/kevogaba/finaxis-frontend/pull/210). Platform source: `PlatformFailedJobController`, `FailedJobAdministrationService` and `docs/operations/background-jobs.md` at `d157449`.

## Rules

- `background_job.view` reads; `background_job.rerun` with its view runs, both in the platform organisation.
- The list has no filter and no institution: a job carries only its kind, a failure code, a time and a count.
- One job's rerun answers 202 **with no body**, which the API client read as a platform failure. It now takes an empty 202 as success; an empty 200 is still a failure.
- A 409 or a 404 on one job means that it is no longer failed. The dialog says so.
- A bulk rerun takes at most 1,000 jobs a call. When `more` is true the message says to run them again.
- Every rerun takes a reason, which the platform audits.

## Tasks

- [x] Task 1: the contract, the rules, the two actions and the empty 202.
- [x] Task 2: the table, its dialogs, the page and the navigation entry.
- [x] Task 3: fake API routes with their contract spec, and the browser spec with axe.
- [x] Task 4: README; the full e2e suite; screenshots.

# Accounting completion: decision log

Choices made while delivering the
[accounting completion slices](../plans/2026-12-23-accounting-completion-00-index.md). The owner asked for
autonomous delivery: recommendations are followed and recorded here, and only what truly needs the owner
is raised. Scope decisions are in the [gap review](2026-12-23-accounting-gap-review.md).

| #   | Decision                                                                         | By      | Why                                                                      | Cost if wrong            |
| --- | -------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------ | ------------------------ |
| 1   | Opening balances stay third                                                      | Owner   |                                                                          |                          |
| 2   | One step at a time, in stacked pull requests, with subagents where useful        | Owner   |                                                                          |                          |
| 3   | "The entire catch-up" means all seven slices, not only slice 1                   | Session | It follows "one step at a time", and slice 1 isn't a stack               | Close the later requests |
| 4   | Stack branches add a suffix to the assigned branch name                          | Session | Stacked requests need more than one branch                               | Rename branches          |
| 5   | Slice 1 is two requests: labels, permissions and refusals, then settlement lines | Session | The second changes journal behaviour and needs its own review            | Merge them               |
| 6   | The contract for this work is a new file; the old one links to it                | Session | The old capture stays true at its own commit                             | Merge the files          |
| 7   | The settlement checkbox ships in 1b, not in slice 5                              | Session | Showing the flag without a way to clear it would leave a maker stuck     | Hide the checkbox        |
| 8   | The year-end preview shows only for a fully divided year with an opened period   | Session | Before that there is no last period to close                             | Change `yearEndState`    |
| 9   | The trial balance always offers the closing journals filter                      | Session | The platform doesn't say which windows hold a closing journal            | Hide it by date          |
| 10  | Figures with no branch read "No branch (institution level)"                      | Session | The platform says "head office", which is also the name of a real branch | Change the label         |

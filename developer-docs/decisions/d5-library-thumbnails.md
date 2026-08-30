# D5 — Library thumbnails

**Status:** approved current iframe delivery; an enforceable 100-project budget
controls future thumbnail work.

## Decision

Keep the current authenticated draft-preview implementation while it meets the
approved budget in
[`../../performance/baselines/library-100-budget.json`](../../performance/baselines/library-100-budget.json).
The clean 100-project baseline is recorded in
[`../performance-baseline.md`](../performance-baseline.md): all 100 iframe
elements are present, 48 preview requests occur in the settled initial window,
and all 100 have requested only after a complete scroll traversal. The profile
now validates 750 ms library-status readiness, 6,500 ms measured traversal,
60-or-fewer initial and exactly 100 after-scroll preview requests, 1 MB
transfer, 50 MB used heap, and bounded main-thread work. It writes the report
and trace before failing a breach, preserving evidence for diagnosis.

Do not add a thumbnail worker, screenshot service, or alternative renderer
based on presumed iframe cost. A delivery-model change must replace this budget
with fresh equivalent evidence; it must not simply relax the current limits.

If profiling justifies a change, specify a revision/draft key, crop, storage,
authorization, cache invalidation, fallback, and rollback behavior before code
is written.

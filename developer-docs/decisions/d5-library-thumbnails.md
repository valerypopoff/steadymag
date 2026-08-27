# D5 — Library thumbnails

**Status:** deferred; Phase 7 re-profiled the 100-project fixture and no budget
is yet breached or agreed.

## Decision

Keep the current authenticated draft-preview implementation until Phase 0/7
profiling proves it misses an agreed request or interaction budget. The first
clean 100-project baseline is recorded in
[`../performance-baseline.md`](../performance-baseline.md): all 100 iframe
elements are present, 48 preview requests occur in the settled initial window,
and all 100 have requested only after a complete scroll traversal. The Phase 7
repeat retained that request pattern and recorded no long tasks. It does not
establish a budget or by itself justify a thumbnail worker.

Do not add a thumbnail worker, screenshot service, or alternative renderer
based on presumed iframe cost.

If profiling justifies a change, specify a revision/draft key, crop, storage,
authorization, cache invalidation, fallback, and rollback behavior before code
is written.

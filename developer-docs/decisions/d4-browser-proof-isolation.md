# D4 — Browser proof isolation

**Status:** approved; initial self-bootstrap and per-scenario project isolation
are implemented.

## Decision

Browser proof targets a fresh, disposable Compose stack by default.
Playwright global setup bootstraps the initial local owner when no owner exists
only on local/loopback hostnames; a remote empty target needs the explicit
one-run `STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP=true` acknowledgement. Each
scenario receives a unique project copied from the untouched bootstrap seed
through the normal command API. An already-bootstrapped target requires explicit
credentials unless an ignored bootstrap-generated credential matches that exact
local target. User-supplied environment credentials are never reused. This
prevents a test run from guessing or modifying an unknown account.

The current product intentionally has no project-delete API. Therefore the
fixture does not create a privileged test-only cleanup endpoint. Disposable
Compose volumes, under the explicitly named `steadymag-e2e` project, are the
cleanup boundary. Automatic Compose lifecycle and dynamic-port orchestration
remain deferred until CI/repeatability evidence warrants their complexity.

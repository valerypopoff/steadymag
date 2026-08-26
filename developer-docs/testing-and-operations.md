# Testing and operations

## Local development

Install once with `pnpm install`, ensure Docker Desktop is running, then start
the live development stack with:

```powershell
npm run dev
```

This launcher starts loopback-only PostgreSQL (`55432`) and SeaweedFS (`58333`),
applies migrations, starts the App at `http://localhost:3000`, and starts Vite
Studio at `http://localhost:5173`. Both `dev` and `dev:stop` use the Docker
Compose plugin when available and automatically fall back to the standalone
`docker-compose` command for Docker Desktop installations that provide that
binary instead.
Bootstrap an owner in Studio on first use. The seeded public Viewer is available
under the App’s `/p/...` route. Stop the processes with `Ctrl+C`; stop
persistent local containers later with:

```powershell
npm run dev:stop
```

For a production-like local topology use `docker compose up --build`, which
adds Caddy and the configured Studio/Viewer `.localhost` origins. Copy
`.env.development.example` to ignored `.env.development` only when overriding
local disposable endpoints; never commit credentials.

## Required checks

| Change type | Minimum verification |
| --- | --- |
| document model/commands/renderer | `pnpm typecheck`, `pnpm test:unit`, targeted render/model test |
| Canvas/Studio interaction | above plus targeted browser E2E where a user gesture changed |
| App route, publishing, auth, media | typecheck, unit/service tests, relevant E2E/public route probe |
| Compose/runtime/config | `pnpm build`, Compose config/startup check, relevant smoke test |
| Markdown-only documentation | inspect links/content and run `git diff --check` |

The standard commands are:

```powershell
pnpm typecheck
pnpm test:unit
pnpm build
pnpm test:e2e
```

`pnpm test:e2e` expects the Compose stack, a bootstrapped disposable owner, and
the `STEADYMAG_E2E_EMAIL` / `STEADYMAG_E2E_PASSWORD` shell environment values.
It mutates the seeded project and creates revisions, so never point it at a
production or valuable shared instance. `STEADYMAG_E2E_BASE_URL` and
`STEADYMAG_E2E_VIEWER_BASE_URL` support an alternate stack.

## Test ownership

- Model resolution/migration/inline colour behaviour:
  `packages/document-model/src/*.test.ts`
- Canvas geometry and selection math:
  `apps/studio/src/canvas-geometry.test.ts`
- App service rules/assets/projects: `apps/app/src/services/*.test.ts` and
  `apps/app/src/app.test.ts`
- Shared visual renderer: `packages/renderer/src/viewer-document.test.tsx`
- Browser publication/Studio flows: `e2e/publish.spec.ts`

When adding a feature, add coverage at the lowest durable layer first. Browser
coverage should protect real interaction seams (focus, selection, drag,
publication, routing), not duplicate every unit assertion.

## Data, backup, and recovery

PostgreSQL stores workspace metadata, drafts, revisions, and asset catalogues.
S3-compatible storage stores normalized images and MP4 sources. The local VM’s
database/media volume is not a backup. Production requires encrypted backups of
both stores outside the VM and regular restores into a clean environment.

Migration files are append-only. Create a new numbered SQL migration and update
the Drizzle journal for schema changes; never edit an applied migration. Before
deploying, verify the App can reach the configured bucket, database, and local
font assets, and that public viewer/media origins agree with the proxy setup.

## Debugging boundaries

- A missing visual feature in Preview/public usually belongs in
  `packages/renderer`, not Canvas CSS.
- A stale save or conflict begins at Studio’s FIFO write boundary and ends at
  the App’s expected-version `saveDraftIfVersion` path; inspect both before
  adding retries.
- A media privacy issue must be traced through the App’s route authorization,
  repository public-reference lookup, and manifest/revision creation—not merely
  the client URL.
- A document data issue should be reproduced with a command/model test before
  a browser-level workaround is considered.

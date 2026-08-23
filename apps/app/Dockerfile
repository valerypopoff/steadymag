FROM node:22-alpine AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/app/package.json apps/app/package.json
COPY packages/document-model/package.json packages/document-model/package.json
COPY packages/font-catalog/package.json packages/font-catalog/package.json
COPY packages/renderer/package.json packages/renderer/package.json
COPY packages/test-fixtures/package.json packages/test-fixtures/package.json
RUN pnpm install --frozen-lockfile
COPY apps/app apps/app
COPY packages/document-model packages/document-model
COPY packages/font-catalog packages/font-catalog
COPY packages/renderer packages/renderer
COPY packages/test-fixtures packages/test-fixtures
RUN pnpm --filter @steadymag/app... build

FROM node:22-alpine
WORKDIR /workspace
ENV NODE_ENV=production
COPY --from=build /workspace/package.json /workspace/pnpm-workspace.yaml ./
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps/app ./apps/app
COPY --from=build /workspace/packages/document-model ./packages/document-model
COPY --from=build /workspace/packages/font-catalog ./packages/font-catalog
COPY --from=build /workspace/packages/renderer ./packages/renderer
COPY --from=build /workspace/packages/test-fixtures ./packages/test-fixtures
EXPOSE 3000
CMD ["sh", "-c", "node apps/app/dist/db/migrate.js && node apps/app/dist/server.js"]

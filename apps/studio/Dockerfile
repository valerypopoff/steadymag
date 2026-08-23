FROM node:22-alpine AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/studio/package.json apps/studio/package.json
COPY packages/document-model/package.json packages/document-model/package.json
COPY packages/font-catalog/package.json packages/font-catalog/package.json
COPY packages/renderer/package.json packages/renderer/package.json
RUN pnpm install --frozen-lockfile
COPY apps/studio apps/studio
COPY packages/document-model packages/document-model
COPY packages/font-catalog packages/font-catalog
COPY packages/renderer packages/renderer
RUN pnpm --filter @steadymag/studio... build

FROM nginx:1.27-alpine
COPY apps/studio/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/studio/dist /usr/share/nginx/html
EXPOSE 80

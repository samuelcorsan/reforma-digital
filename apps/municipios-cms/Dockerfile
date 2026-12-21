FROM node:24-bookworm-slim
RUN npm install -g pnpm@11.1.1
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/design/package.json packages/design/
COPY packages/municipios/package.json packages/municipios/
COPY apps/municipios/package.json apps/municipios/
COPY apps/municipios-cms/package.json apps/municipios-cms/
RUN pnpm install --frozen-lockfile
COPY --chown=node:node . .
RUN mkdir -p /publicaciones && chown -R node:node /publicaciones apps/municipios-cms apps/municipios
USER node
WORKDIR /repo/apps/municipios-cms
RUN pnpm build
CMD ["pnpm","start"]

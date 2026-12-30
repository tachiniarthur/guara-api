# Imagem da API (e do worker: mesmo código, outro comando). Build em etapas: as dependências de
# desenvolvimento ficam fora da imagem final.

FROM node:24-alpine AS base
# Mesma versão do campo packageManager do package.json.
RUN npm install -g pnpm@12.10.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
# Sem scripts: o husky e o binário do Supabase CLI não servem no build.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm build

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
# API: `node dist/main`. Worker: `node dist/worker`. As migrações não rodam na subida (veja
# docs/progress/deploy.md): são um passo separado, antes de subir a versão nova.
CMD ["node", "dist/main"]

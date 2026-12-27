# syntax=docker/dockerfile:1
# Bản chạy thật: build Next.js standalone, chạy migration, thêm kênh còn thiếu rồi mới mở app.

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .

# Gói script chuẩn bị cơ sở dữ liệu thành một file, để image cuối không cần drizzle-kit và tsx.
# esbuild đi kèm tsx nên không nằm ở node_modules gốc.
RUN node -e "const from = [require.resolve('tsx')]; require(require.resolve('esbuild', { paths: from })).buildSync({ entryPoints: ['scripts/container-start.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'container-start.mjs', define: { RUN_ON_START: 'true' } })"

RUN pnpm build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/container-start.mjs ./container-start.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "node container-start.mjs && exec node server.js"]

# syntax=docker/dockerfile:1
FROM node:20-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev --workspace=@maple/api --include-workspace-root

FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --workspace=@maple/api --include-workspace-root
COPY apps/api apps/api
RUN npm run db:generate --workspace=@maple/api && npm run build --workspace=@maple/api

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo
RUN addgroup -S maple && adduser -S maple -G maple
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=build /repo/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /repo/node_modules/@prisma ./node_modules/@prisma
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY apps/api/package.json apps/api/package.json
COPY apps/api/prisma apps/api/prisma
USER maple
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]

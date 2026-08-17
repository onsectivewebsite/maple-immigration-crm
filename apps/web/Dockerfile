# syntax=docker/dockerfile:1
FROM node:20-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --workspace=@maple/web --include-workspace-root
COPY apps/web apps/web
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build --workspace=@maple/web

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo/apps/web
RUN addgroup -S maple && adduser -S maple -G maple
COPY --from=build /repo/node_modules /repo/node_modules
COPY --from=build /repo/package.json /repo/package.json
COPY --from=build /repo/apps/web/package.json ./package.json
COPY --from=build /repo/apps/web/.next ./.next
COPY --from=build /repo/apps/web/public ./public
COPY --from=build /repo/apps/web/next.config.mjs ./next.config.mjs
USER maple
EXPOSE 3000
CMD ["/repo/node_modules/.bin/next", "start", "-p", "3000"]

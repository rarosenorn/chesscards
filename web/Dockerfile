FROM node:24-alpine AS builder
WORKDIR /web
COPY package*.json ./
COPY patches ./patches
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /web
ENV NODE_ENV=production PORT=3001
COPY --from=builder /web/package.json ./
COPY --from=builder /web/node_modules node_modules/
COPY --from=builder /web/build build/
COPY --from=builder /web/scripts/migrate.js scripts/migrate.js
COPY --from=builder /web/migrations migrations/
EXPOSE 3001
USER node
CMD ["node", "build"]

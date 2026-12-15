# Build environment
FROM node:24-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

COPY src/ ./src/
COPY test/ ./test/

RUN npm run build

# Runtime environment
FROM node:24-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./

RUN npm ci --omit=dev

COPY --from=builder /app/dist/src/ ./dist/src/

USER node

EXPOSE 3000

CMD ["node", "dist/src/server.js"]
# Image gộp: build frontweb rồi để backend-node phục vụ cả API lẫn giao diện
FROM node:22-bookworm-slim AS web
WORKDIR /src/frontweb
COPY frontweb/package*.json ./
RUN npm ci
COPY frontweb/ ./
RUN npm run build

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY backend-node/package*.json ./
# lockfile backend đang lệch package.json => dùng npm install
RUN npm install --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=5680 WEB_DIST_PATH=/app/web
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY backend-node/ ./
COPY --from=web /src/frontweb/dist ./web
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 5680
CMD ["node", "src/server.js"]

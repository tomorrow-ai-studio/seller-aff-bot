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
# ffmpeg/ffprobe: ghép, xuất video; fonts-*: có đủ chữ tiếng Việt cho phụ đề
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg fontconfig fonts-roboto-unhinted fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
# Các font chọn được trong studio không có trên Linux => thay bằng font tương ứng có tiếng Việt
RUN { echo '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>'; \
  for pair in 'Arial|Roboto' 'Verdana|DejaVu Sans' 'Tahoma|DejaVu Sans' 'Times New Roman|DejaVu Serif' 'Georgia|DejaVu Serif' 'Courier New|DejaVu Sans Mono'; do \
    echo "<match target=\"pattern\"><test name=\"family\"><string>${pair%|*}</string></test><edit name=\"family\" mode=\"assign\" binding=\"strong\"><string>${pair#*|}</string></edit></match>"; \
  done; echo '</fontconfig>'; } > /etc/fonts/local.conf && fc-cache -f
# CLI cho gói ChatGPT (codex) và gói Claude (claude); đăng nhập lúc chạy, không đưa token vào image
ARG CODEX_VERSION=0.180.0
ARG CLAUDE_CODE_VERSION=2.1.358
RUN npm install -g --no-audit --no-fund @openai/codex@${CODEX_VERSION} @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
  && npm cache clean --force && codex --version && claude --version
ENV NODE_ENV=production PORT=5680 WEB_DIST_PATH=/app/web
# Phiên đăng nhập của hai CLI; gắn volume vào đây để giữ lại khi tạo lại container
ENV CODEX_HOME=/home/node/.codex CLAUDE_CONFIG_DIR=/home/node/.claude DISABLE_AUTOUPDATER=1
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY backend-node/ ./
COPY --from=web /src/frontweb/dist ./web
RUN mkdir -p /app/data "$CODEX_HOME" "$CLAUDE_CONFIG_DIR" && chown -R node:node /app/data /home/node
USER node
EXPOSE 5680
CMD ["node", "src/server.js"]

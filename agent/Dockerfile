# Mỗi CLI một image: container này không có công cụ hay phiên đăng nhập của container kia.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git ripgrep python3 make g++ \
    ffmpeg fontconfig fonts-roboto-unhinted fonts-dejavu-core \
  && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory /work \
  && git config --system core.autocrlf true
# .git được gắn chỉ đọc nên git không được ghi lại index khi chạy status
ENV GIT_OPTIONAL_LOCKS=0
# Tạo sẵn để volume mới nhận đúng chủ sở hữu là node
RUN mkdir -p /work/backend-node/node_modules /work/frontweb/node_modules && chown -R node:node /work
WORKDIR /work

FROM base AS claude
ARG CLAUDE_CODE_VERSION=2.1.358
RUN npm install -g --no-audit --no-fund @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} && npm cache clean --force && claude --version
ENV CLAUDE_CONFIG_DIR=/home/node/.claude DISABLE_AUTOUPDATER=1
RUN mkdir -p "$CLAUDE_CONFIG_DIR" && chown -R node:node /home/node
USER node
ENTRYPOINT ["claude"]

FROM base AS codex
ARG CODEX_VERSION=0.180.0
RUN npm install -g --no-audit --no-fund @openai/codex@${CODEX_VERSION} && npm cache clean --force && codex --version
ENV CODEX_HOME=/home/node/.codex
RUN mkdir -p "$CODEX_HOME" && chown -R node:node /home/node
USER node
ENTRYPOINT ["codex"]

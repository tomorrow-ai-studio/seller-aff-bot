#!/usr/bin/env bash
# Build + push image rồi deploy chart video-ban-hang.
#   IMAGE=registry/x/video-ban-hang TAG=1.2.10 ./scripts/deploy-video-ban-hang.sh [prod] [--skip-build] [--dry-run]
set -euo pipefail
ENV="${1:-prod}"; shift || true
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; REPO="$(cd "$ROOT/../.." && pwd)"
IMAGE="${IMAGE:?Đặt IMAGE=<registry>/video-ban-hang}"; TAG="${TAG:-$(git -C "$REPO" rev-parse --short HEAD)}"
NS="${NS:-seller-aff-bot}"; BUILD=1; EXTRA=()
for a in "$@"; do case "$a" in --skip-build) BUILD=0;; --dry-run) EXTRA+=(--dry-run=server);; esac; done
if [[ $BUILD == 1 ]]; then
  docker build -t "$IMAGE:$TAG" "$REPO"
  docker push "$IMAGE:$TAG"
fi
# Có values-private.yaml thì luôn nạp: app chưa có đăng nhập, không được mở Ingress
PRIVATE="$ROOT/environments/$ENV/video-ban-hang/values-private.yaml"
VALUES=(-f "$ROOT/environments/$ENV/video-ban-hang/values.yaml")
if [[ -f $PRIVATE ]]; then VALUES+=(-f "$PRIVATE"); fi
helm upgrade --install video-ban-hang "$ROOT/charts/video-ban-hang" -n "$NS" --create-namespace \
  "${VALUES[@]}" \
  --set image.repository="$IMAGE" --set image.tag="$TAG" "${EXTRA[@]}"
kubectl -n "$NS" rollout status deploy/video-ban-hang --timeout=5m

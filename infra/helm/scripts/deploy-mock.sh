#!/usr/bin/env bash
# Deploy trang mock design system lên k3s.
#   ./scripts/deploy-mock.sh                 # mode configmap (không cần registry)
#   IMAGE=ghcr.io/org/studio-design-mock:0.1.0 ./scripts/deploy-mock.sh   # mode image
# Biến: NS (mặc định studio-mock), HOST (mặc định mock-aivideocreator.vodka.bid)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DS="$(cd "$ROOT/../../design-system" && pwd)"
CHART="$ROOT/charts/design-mock"
NS="${NS:-studio-mock}"
HOST="${HOST:-mock-aivideocreator.vodka.bid}"
ARGS=(--set ingress.host="$HOST")

(cd "$DS" && node scripts/build.mjs --check >/dev/null && node scripts/build.mjs >/dev/null)

if [[ -n "${IMAGE:-}" ]]; then
  ARGS+=(--set mode=image --set image.repository="${IMAGE%:*}" --set image.tag="${IMAGE##*:}")
else
  # Gốc trang: app preview (React); /design-system/: trang design system
  rm -rf "$CHART/site" "$CHART/conf"
  mkdir -p "$CHART/site/design-system/dist" "$CHART/site/design-system/css" "$CHART/conf"
  cp -R "$DS/app-preview/." "$CHART/site/" && rm -f "$CHART/site/README.md"
  cp "$DS/index.html" "$CHART/site/design-system/"
  cp "$DS/dist/tokens.css" "$CHART/site/design-system/dist/"
  cp "$DS/css/components.css" "$CHART/site/design-system/css/"
  cp "$DS/nginx.conf" "$CHART/conf/default.conf"
  ARGS+=(--set mode=configmap)
fi

helm upgrade --install design-mock "$CHART" -n "$NS" --create-namespace "${ARGS[@]}" "$@"
kubectl -n "$NS" rollout status deploy/design-mock --timeout=120s
echo "=> https://$HOST"

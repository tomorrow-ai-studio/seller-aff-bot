#!/usr/bin/env bash
# Triển khai trực tiếp bằng Helm (không qua Fleet). Release vẫn hiện trong Rancher > Apps > Installed Apps.
#   ./scripts/deploy.sh <dev|staging|prod> [infra|studio|all] [--dry-run]
set -euo pipefail
ENV="${1:?Dùng: deploy.sh <dev|staging|prod> [infra|studio|all] [--dry-run]}"
PART="${2:-all}"
DRY="${3:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS="studio-${ENV}"
EXTRA=()
[[ "$DRY" == "--dry-run" ]] && EXTRA+=(--dry-run=server)

[[ -d "$ROOT/environments/$ENV" ]] || { echo "Không có môi trường: $ENV" >&2; exit 1; }

kubectl get ns "$NS" >/dev/null 2>&1 || kubectl create ns "$NS"

for s in studio-llm-keys studio-s3; do
  kubectl -n "$NS" get secret "$s" >/dev/null 2>&1 || {
    echo "Thiếu secret $s trong $NS. Chạy: ./scripts/create-secrets.sh $ENV" >&2; exit 1; }
done

if [[ "$PART" == "infra" || "$PART" == "all" ]]; then
  kubectl get crd clusters.postgresql.cnpg.io >/dev/null 2>&1 || {
    echo "Chưa cài CloudNativePG operator. Cài bằng:" >&2
    echo "  helm repo add cnpg https://cloudnative-pg.github.io/charts" >&2
    echo "  helm upgrade --install cnpg cnpg/cloudnative-pg --version 0.30.0 -n cnpg-system --create-namespace" >&2
    exit 1; }
  helm dependency build "$ROOT/charts/studio-infra"
  helm upgrade --install studio-infra "$ROOT/charts/studio-infra" -n "$NS" \
    -f "$ROOT/environments/$ENV/infra/values.yaml" "${EXTRA[@]}"
fi

if [[ "$PART" == "studio" || "$PART" == "all" ]]; then
  helm upgrade --install studio "$ROOT/charts/studio" -n "$NS" \
    -f "$ROOT/environments/$ENV/studio/values.yaml" "${EXTRA[@]}"
fi

#!/usr/bin/env bash
# Tạo các Secret cho 1 môi trường từ file secrets/<env>.env (KHÔNG commit file này).
#   ./scripts/create-secrets.sh <dev|staging|prod> [--seal]
#   --seal : xuất SealedSecret ra secrets/<env>.sealed.yaml (cần kubeseal + controller) để commit vào git
set -euo pipefail
ENV="${1:?Dùng: create-secrets.sh <dev|staging|prod> [--seal]}"
MODE="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS="studio-${ENV}"
FILE="$ROOT/secrets/${ENV}.env"
[[ -f "$FILE" ]] || { echo "Thiếu $FILE (copy từ secrets/example.env)" >&2; exit 1; }

set -a; source "$FILE"; set +a
: "${S3_ROOT_USER:?}" "${S3_ROOT_PASSWORD:?}" "${LITELLM_MASTER_KEY:?}"

# Mọi biến *_API_KEY / *_KEY (trừ S3_*) => secret studio-llm-keys
LLM_ARGS=()
while IFS='=' read -r k _; do
  [[ "$k" =~ ^S3_ ]] && continue
  [[ "$k" =~ (_KEY|_API_KEY|_TOKEN)$ ]] && LLM_ARGS+=(--from-literal="$k=${!k}")
done < <(grep -E '^[A-Z0-9_]+=' "$FILE")

render() {
  kubectl -n "$NS" create secret generic studio-llm-keys "${LLM_ARGS[@]}" --dry-run=client -o yaml
  echo "---"
  kubectl -n "$NS" create secret generic studio-s3 \
    --from-literal=rootUser="$S3_ROOT_USER" --from-literal=rootPassword="$S3_ROOT_PASSWORD" \
    --dry-run=client -o yaml
}

if [[ "$MODE" == "--seal" ]]; then
  OUT="$ROOT/secrets/${ENV}.sealed.yaml"
  render | kubeseal --format yaml > "$OUT"
  echo "Đã tạo $OUT (an toàn để commit)."
else
  kubectl get ns "$NS" >/dev/null 2>&1 || kubectl create ns "$NS"
  render | kubectl apply -f -
fi

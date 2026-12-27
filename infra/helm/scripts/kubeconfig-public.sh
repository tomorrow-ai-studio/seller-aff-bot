#!/usr/bin/env bash
# Đổi kubeconfig tải từ Rancher sang địa chỉ công khai để dùng được ngoài mạng nội bộ.
#   ./scripts/kubeconfig-public.sh ~/Downloads/local.yaml            # ghi vào infra/local.yaml
#   ./scripts/kubeconfig-public.sh ~/Downloads/local.yaml khac.yaml  # ghi ra file khác
# Chỉ ghi khi file mới kết nối được. File cũ được giữ ở ~/.kube/<tên>.cu
set -euo pipefail
umask 077
SRC="${1:?Dùng: $0 <file tải từ Rancher> [file đích]}"
REPO="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="${2:-$REPO/infra/local.yaml}"
FROM="${FROM:-https://rancher.onprem.local}"; TO="${TO:-https://rancher.vodka.bid}"
die() { echo "$*" >&2; exit 1; }

[[ -f $SRC ]] || die "Không thấy file: $SRC"
grep -q '^kind: *"\{0,1\}Config' "$SRC" || die "Đây không phải kubeconfig: $SRC"
grep -qF -e "$FROM" -e "$TO" "$SRC" || die "File không trỏ tới $FROM"
DIR="$(cd "$(dirname "$OUT")" && pwd)"; OUT="$DIR/$(basename "$OUT")"
# File có token: không cho nằm trong repo nếu git không bỏ qua
if git -C "$DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1 && ! git -C "$DIR" check-ignore -q "$(basename "$OUT")"; then
  die "Git không bỏ qua $OUT, có thể lỡ commit token. Hãy chọn chỗ khác."
fi

NEW="$(mktemp)"; trap 'rm -f "$NEW"' EXIT
# Bỏ CA nội bộ (có thể trải nhiều dòng): tên miền công khai dùng chứng chỉ máy nào cũng tin
awk -v from="$FROM" -v to="$TO" '
  { sub(/\r$/, ""); match($0, /^ */); indent = RLENGTH }
  skip && (indent > ca || $0 == "") { next }
  { skip = 0 }
  /^ *certificate-authority-data:/ { skip = 1; ca = indent; next }
  { at = index($0, from); if (at) $0 = substr($0, 1, at - 1) to substr($0, at + length(from)); print }
' "$SRC" > "$NEW"

echo "Đang thử kết nối qua $TO ..."
kubectl --kubeconfig "$NEW" --request-timeout=20s auth whoami >/dev/null || die "Không kết nối được. Chưa ghi gì, file cũ còn nguyên."
if [[ -f $OUT ]] && ! cmp -s "$NEW" "$OUT"; then
  mkdir -p ~/.kube; cp "$OUT" ~/.kube/"$(basename "$OUT").cu"
  echo "Đã giữ file cũ ở ~/.kube/$(basename "$OUT").cu"
fi
cat "$NEW" > "$OUT"
echo "Xong: $OUT"
ttl=$(sed -n 's/^# ttl: *\([0-9]*\).*/\1/p' "$OUT"); at=$(sed -n 's/^# createdTimestamp: *\([0-9TZ:-]*\).*/\1/p' "$OUT")
if [[ -n $ttl && -n $at ]]; then echo "Token hết hạn: $(date -d "$at + $ttl seconds" '+%H:%M %d/%m/%Y' 2>/dev/null || echo "$ttl giây sau $at")"; fi
echo "Nên xóa file vừa tải về, vì nó cũng chứa token: $SRC"

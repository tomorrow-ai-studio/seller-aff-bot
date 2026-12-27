#!/usr/bin/env bash
# Khôi phục dữ liệu app từ kho sao lưu. Dữ liệu đang có được dời vào thư mục truoc-khoi-phuc-<giờ>, không bị xóa.
#   ./scripts/restore-video-ban-hang.sh list
#   ./scripts/restore-video-ban-hang.sh <mã snapshot|latest>          # app tắt trong lúc khôi phục
#   PVC=<tên> ./scripts/restore-video-ban-hang.sh latest              # thử vào ổ khác, không đụng tới app
set -euo pipefail
SNAP="${1:?Dùng: $0 list | <mã snapshot> | latest}"
[[ $SNAP =~ ^[a-z0-9]+$ ]] || { echo "Mã snapshot không hợp lệ" >&2; exit 1; }
NS="${NS:-seller-aff-bot}"; APP=video-ban-hang; PVC="${PVC:-$APP-data}"; POD="$APP-restore"
NODE="${NODE:-big-pc}"; IMAGE="${IMAGE:-restic/restic:0.18.1}"
k() { kubectl -n "$NS" "$@"; }
STOPPED=0
cleanup() {
  k delete pod "$POD" --ignore-not-found --wait=true >/dev/null
  if [[ $STOPPED == 1 ]]; then k scale "deploy/$APP" --replicas=1; fi
}
trap cleanup EXIT

if [[ $SNAP == list ]]; then
  CMD='restic snapshots'
else
  CMD='
    ts=$(date +%Y%m%d-%H%M%S); new=/data/.khoi-phuc-$ts; old=/data/truoc-khoi-phuc-$ts
    restic restore '"$SNAP"' --host '"$APP"' --target "$new" --verify
    [ -s "$new/snapshot/drama_generator.db" ] && [ -d "$new/data/storage" ] || { echo "Bản sao lưu thiếu dữ liệu"; exit 1; }
    mkdir "$old"; cd /data
    for f in *.db *.db-wal *.db-shm storage .text-provider.json .claude-plan.json; do if [ -e "$f" ]; then mv "$f" "$old/"; fi; done
    mv "$new"/snapshot/*.db /data/
    mv "$new/data/storage" /data/
    for f in .text-provider.json .claude-plan.json; do if [ -e "$new/data/$f" ]; then mv "$new/data/$f" /data/; fi; done
    rm -rf "$new"
    echo "Xong. Dữ liệu cũ nằm ở $old"'
  if [[ $PVC == "$APP-data" ]]; then
    STOPPED=1
    k scale "deploy/$APP" --replicas=0
    k wait --for=delete pod -l "app.kubernetes.io/name=$APP" --timeout=120s
  fi
fi
k apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata: { name: $POD, labels: { app: $APP-backup-job } }
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  nodeSelector: { kubernetes.io/hostname: $NODE }
  securityContext: { runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000 }
  containers:
    - name: restic
      image: $IMAGE
      command:
        - sh
        - -ec
        - |
$(sed 's/^/          /' <<<"$CMD")
      env:
        - { name: RESTIC_REPOSITORY, value: "rest:http://$APP-backup:8000/" }
        - { name: RESTIC_CACHE_DIR, value: /tmp/cache }
        - { name: GOMAXPROCS, value: "2" }
        - { name: RESTIC_PASSWORD, valueFrom: { secretKeyRef: { name: $APP-backup, key: password } } }
      volumeMounts:
        - { name: data, mountPath: /data }
  volumes:
    - { name: data, persistentVolumeClaim: { claimName: $PVC } }
YAML
until phase=$(k get pod "$POD" -o jsonpath='{.status.phase}'); [[ $phase == Succeeded || $phase == Failed ]]; do sleep 2; done
k logs "$POD"
[[ $phase == Succeeded ]]

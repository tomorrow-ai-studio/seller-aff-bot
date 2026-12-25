# Helm: triển khai AI Video Studio theo môi trường

Mỗi môi trường (`dev`, `staging`, `prod`) chạy trong **một namespace riêng** (`studio-<env>`) trên cùng cluster k3s, gồm 2 release:

| Release | Chart | Nội dung |
|---|---|---|
| `studio-infra` | [charts/studio-infra](charts/studio-infra) | Postgres (CloudNativePG), MinIO (S3) và Temporal (chart chính thức 1.10.0) |
| `studio` | [charts/studio](charts/studio) | UI, API, `worker-llm` / `worker-media` / `worker-render`, LiteLLM gateway, Ingress |

```
infra/helm/
├── charts/
│   ├── studio-infra/          # Postgres + MinIO + Temporal
│   └── studio/                # ứng dụng
├── environments/
│   ├── _platform/cnpg-operator/fleet.yaml   # cài 1 lần cho cả cluster
│   ├── dev/{infra,studio}/{fleet.yaml,values.yaml}
│   ├── staging/{infra,studio}/...
│   └── prod/{infra,studio}/...
├── scripts/
│   ├── create-secrets.sh      # tạo Secret từ secrets/<env>.env
│   └── deploy.sh              # helm upgrade --install trực tiếp
└── secrets/example.env        # mẫu; secrets/<env>.env bị .gitignore
```

## Tên cố định giữa các release

Các release tham chiếu nhau qua tên cố định. Nếu đổi tên ở chart này thì phải đổi theo ở chart kia.

| Tài nguyên | Tên | Dùng bởi |
|---|---|---|
| Postgres service (ghi) | `studio-pg-rw:5432` | Temporal, LiteLLM, app |
| Secret DB (CNPG tự sinh) | `studio-pg-app` (`username`, `password`, `uri`) | Temporal, LiteLLM, app |
| Database | `studio`, `temporal`, `temporal_visibility`, `litellm` (owner `studio`) | |
| MinIO | `studio-minio:9000`, bucket `studio` | app, Job render |
| Temporal frontend | `studio-temporal-frontend:7233` | workers, API |
| Secret provider | `studio-llm-keys` (tự tạo) | LiteLLM, worker-media, worker-render |
| Secret S3 | `studio-s3` (`rootUser`, `rootPassword`) (tự tạo) | MinIO, app |

## Yêu cầu trước (một lần cho mỗi cluster)

1. **CloudNativePG operator**: dùng bundle `environments/_platform/cnpg-operator`, hoặc cài thủ công:
   ```bash
   helm repo add cnpg https://cloudnative-pg.github.io/charts
   helm upgrade --install cnpg cnpg/cloudnative-pg --version 0.30.0 -n cnpg-system --create-namespace
   ```
2. **cert-manager** cùng một `ClusterIssuer` tên `letsencrypt-prod`. Nếu ClusterIssuer có tên khác thì sửa `ingress.tls.clusterIssuer`.
3. **DNS** trỏ các host trong `environments/*/studio/values.yaml` về IP của Traefik. Các host đang là placeholder `*.vodka.bid`, cần đổi theo domain thật.
4. *(Khi có GPU)* cài NVIDIA device plugin, gắn label/taint cho GPU node, rồi bật phần `renderJob` trong `environments/prod/studio/values.yaml`.

## Bước 1: tạo Secret

```bash
cp secrets/example.env secrets/dev.env     # điền key thật
./scripts/create-secrets.sh dev            # apply trực tiếp vào studio-dev
# hoặc dùng GitOps: tạo SealedSecret để commit
./scripts/create-secrets.sh dev --seal     # => secrets/dev.sealed.yaml
```

Mọi biến kết thúc bằng `_KEY`, `_API_KEY` hoặc `_TOKEN` được đưa vào `studio-llm-keys`. Thêm provider mới chỉ cần thêm một dòng vào file `.env`.

## Bước 2a: deploy bằng Helm CLI

```bash
./scripts/deploy.sh dev                 # infra + studio
./scripts/deploy.sh prod studio         # chỉ app
./scripts/deploy.sh staging all --dry-run
```

Release cài theo cách này vẫn hiện trong **Rancher → Apps → Installed Apps**, nên vẫn xem, rollback và sửa values từ Rancher được.

## Bước 2b: deploy bằng Rancher Fleet (GitOps)

Trong Rancher, vào **Continuous Delivery → Git Repos → Add Repository**:
- **Repo:** repo chứa thư mục này. **Branch:** `main`.
- **Paths:** một GitRepo cho mỗi môi trường, để bật/tắt từng môi trường độc lập:
  - `studio-platform`: `infra/helm/environments/_platform/cnpg-operator`
  - `studio-dev`: `infra/helm/environments/dev/infra`, `infra/helm/environments/dev/studio`
  - `studio-prod`: `infra/helm/environments/prod/infra`, `infra/helm/environments/prod/studio`

Fleet tự chạy `helm dependency update` cho chart Temporal.

> ⚠️ **Cần kiểm tra lần đầu:** `fleet.yaml` trỏ chart bằng đường dẫn tương đối ra ngoài thư mục bundle (`../../../charts/...`). Tài liệu Fleet không nói rõ trường hợp này. Nếu bundle báo lỗi không tìm thấy chart, có 2 cách xử lý:
> 1. Đổi `helm.chart` thành URL go-getter, ví dụ `git::https://<git-host>/<repo>.git//infra/helm/charts/studio?ref=main`.
> 2. Đẩy chart lên OCI registry, ví dụ `oci://ghcr.io/your-org/charts/studio`.

Thứ tự khởi động: release `studio` không chờ `studio-infra`. Các pod app sẽ restart vài lần cho tới khi Postgres và Temporal sẵn sàng, mất khoảng 2–3 phút ở lần đầu.

## Khác biệt giữa các môi trường

| | dev | staging | prod |
|---|---|---|---|
| Postgres | 1 instance, 5Gi | 1, 10Gi | 3 (HA), 50Gi Longhorn |
| MinIO | 20Gi, mở console | 50Gi | 500Gi Longhorn |
| Temporal server | 1 | 1 | 2 |
| App | 1 replica, tag `dev`, pull Always | tag `0.1.0-rc` | HPA cho api và worker, 2 replica LiteLLM |
| Model | Gemini Flash cho mọi bước văn bản | mặc định | mặc định (Claude / GPT) |
| Ngân sách mỗi project | $3 | $10 | $20 |

## Thao tác thường dùng

```bash
# Đổi model cho một bước: sửa pipeline.steps trong environments/<env>/studio/values.yaml rồi deploy lại.
# Pod tự restart nhờ checksum annotation.

# Temporal UI
kubectl -n studio-dev port-forward svc/studio-temporal-web 8080:8080

# Xem Job render đang chạy
kubectl -n studio-prod get jobs -l app.kubernetes.io/component=render-job
```

## Việc còn phải làm

- **Image app chưa tồn tại.** Các image `studio-api`, `studio-ui`, `studio-worker`, `studio-renderer` đang trỏ tới `ghcr.io/your-org`; cần sửa `global.imageRegistry` sau khi dựng CI.
- **Hợp đồng với code app.** Code cần đọc các biến môi trường do chart cung cấp: `DATABASE_URL`, `TEMPORAL_ADDRESS`, `TEMPORAL_TASK_QUEUE`, `S3_*`, `LITELLM_BASE_URL`, `LITELLM_API_KEY`, `PIPELINE_CONFIG`, `RENDER_JOB_TEMPLATE`.
- **Ghim tag image.** `minio` và `litellm` đang dùng tag trôi (`latest`, `main-stable`). Hãy ghim tag cụ thể trước khi lên prod. Ngoài ra, bản cộng đồng của MinIO đã ngừng phát hành image thường xuyên; nếu cần thì cân nhắc thay bằng SeaweedFS/Garage hoặc S3 bên ngoài (`minio.enabled: false` + sửa `connections.s3`).
- **Backup Postgres** (CNPG + barman-cloud → MinIO/S3) chưa được bật.

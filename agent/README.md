# Claude Code và Codex trong container

Hai container riêng để viết code cho dự án này. Mỗi container chỉ có một CLI và phiên đăng nhập của nó. App vẫn dùng image và `compose.yaml` ở thư mục gốc, không liên quan tới đây.

Chạy mọi lệnh ở thư mục gốc của dự án.

## Lần đầu

```
docker compose -f compose.agent.yaml build
docker compose -f compose.agent.yaml run --rm claude auth login
docker compose -f compose.agent.yaml run --rm codex login --device-auth
docker compose -f compose.agent.yaml run --rm --entrypoint sh codex -c "cd backend-node && npm install --no-package-lock; cd ../frontweb && npm ci"
```

Lệnh cuối cài dependency bản Linux vào volume dùng chung cho cả hai, không đụng tới `node_modules` trên máy. Chạy lại khi `package.json` đổi.

## Hằng ngày

```
docker compose -f compose.agent.yaml run --rm claude
docker compose -f compose.agent.yaml run --rm codex --sandbox danger-full-access
```

Giao một việc rồi để tự chạy, không hỏi quyền:

```
docker compose -f compose.agent.yaml run --rm claude -p "Việc cần làm" --dangerously-skip-permissions
docker compose -f compose.agent.yaml run --rm codex exec --dangerously-bypass-approvals-and-sandbox "Việc cần làm"
```

Các cờ bỏ hỏi quyền chỉ dùng trong container này, đừng dùng trực tiếp trên máy. Codex cần tắt sandbox riêng vì container đã bỏ các quyền mà sandbox đó cần; ranh giới bảo vệ lúc này là chính container.

## Agent được và không được làm gì

- Đọc, sửa, xóa được code trong dự án, và ra được internet. Commit hoặc sao lưu trước khi giao việc lớn.
- Không ghi được `.git`. Bạn xem `git diff` rồi tự commit trên máy. Xem kỹ cả `package.json` và các script, vì chúng sẽ chạy trên máy bạn.
- `infra/` và `backend-node/data/` hiện ra là thư mục rỗng, nên `git status` trong container báo các file ở `infra/` đã bị xóa. Đó là do che, file thật vẫn còn.
- Những gì đã commit thì agent vẫn đọc được qua lịch sử git, nên đừng commit khóa thật.

Có thêm thư mục bí mật thì khai báo ở `tmpfs` trong `compose.agent.yaml`.

## Nâng phiên bản

Đổi `CLAUDE_CODE_VERSION` hoặc `CODEX_VERSION` trong `agent/Dockerfile` rồi build lại. Đăng xuất và xóa phiên: `docker volume rm agent_claude` hoặc `docker volume rm agent_codex`.

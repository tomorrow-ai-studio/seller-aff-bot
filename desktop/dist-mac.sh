#!/bin/bash
# Tạo bộ cài macOS (.dmg) cho chip Apple (arm64) và Intel (x64).
# Lần đầu: npm ci --ignore-scripts, rồi: bash dist-mac.sh
# Thêm "lite" để tạo bản không kèm example_drama: bash dist-mac.sh lite
set -e
cd "$(dirname "${BASH_SOURCE[0]}")"

# Không có chứng chỉ Apple nên chỉ ký tạm (identity "-" trong tệp cấu hình)
export CSC_IDENTITY_AUTO_DISCOVERY=false
CONFIG=electron-builder-mac.json
[ "$1" = "lite" ] && CONFIG=electron-builder-mac-lite.json

bash scripts/prepare-mac.sh
npm run prepare-backend
npm run build:front
npm run copy-front
npx electron-builder --mac --config "$CONFIG"

echo "Đã tạo xong, xem trong desktop/release/"
ls -lh release/*.dmg

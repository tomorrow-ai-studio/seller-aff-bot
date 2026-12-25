#!/bin/bash
# Chuẩn bị phần riêng cho macOS: ffmpeg/ffprobe chạy độc lập và thư viện nhị phân cho cả Intel lẫn Apple Silicon.
# Tệp đã có và đúng mã kiểm tra thì bỏ qua.
set -e
cd "$(dirname "${BASH_SOURCE[0]}")/.."

BASE="https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1"
get() { # <arch> <tên> <sha256>
  local out="ffmpeg-mac/$1/$2"
  mkdir -p "ffmpeg-mac/$1"
  if ! echo "$3  $out" | shasum -a 256 -c - >/dev/null 2>&1; then
    curl -fL --retry 3 -sS -o "$out" "$BASE/$2-darwin-$1"
    echo "$3  $out" | shasum -a 256 -c -
  fi
  chmod 755 "$out"
}
get arm64 ffmpeg  a90e3db6a3fd35f6074b013f948b1aa45b31c6375489d39e572bea3f18336584
get arm64 ffprobe bb2db6f5d8cef919da12fbf592119a987202a8c060a886f3cab091f9cab90b64
get x64   ffmpeg  ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894
get x64   ffprobe fa3add0ce901f7241abe0dfc0155d958fc834aca3f8ce61f87cc712ae669c1e0

# npm chỉ cài thư viện nhị phân của máy đang chạy; lấy thêm bản cho loại chip còn lại, đúng phiên bản trong package-lock.json
for arch in arm64 x64; do
  for name in "@img/sharp-darwin-$arch" "@img/sharp-libvips-darwin-$arch" "@libsql/darwin-$arch"; do
    dir="node_modules/$name"
    [ -f "$dir/package.json" ] && continue
    version=$(node -p "require('./package-lock.json').packages['$dir'].version")
    want=$(node -p "require('./package-lock.json').packages['$dir'].integrity")
    tmp=$(mktemp -d)
    got=$(npm pack "$name@$version" --registry=https://registry.npmjs.org/ --strict-ssl=true --pack-destination "$tmp" --json 2>/dev/null \
      | node -p "const r=JSON.parse(require('fs').readFileSync(0,'utf8')); (Array.isArray(r)?r[0]:Object.values(r)[0]).integrity")
    [ "$got" = "$want" ] || { echo "Sai mã kiểm tra: $name"; exit 1; }
    mkdir -p "$dir"
    tar -xzf "$tmp"/*.tgz -C "$dir" --strip-components=1
    rm -rf "$tmp"
    echo "Đã thêm $name $version"
  done
done

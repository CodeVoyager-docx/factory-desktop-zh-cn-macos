#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "❌ 本脚本仅支持 macOS。"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "❌ 未检测到 Node.js，请先安装 Node.js 22+（例如：brew install node）。"
  exit 1
fi

if ! command -v git >/dev/null 2>&1; then
  echo "❌ 未检测到 git，请先安装 Xcode Command Line Tools（xcode-select --install）。"
  exit 1
fi

chmod +x "$ROOT_DIR/bin/factory-zh" "$ROOT_DIR/lib/mac-patcher.mjs"
"$ROOT_DIR/bin/factory-zh" link
exec "$ROOT_DIR/bin/factory-zh" install --quit --launch "$@"

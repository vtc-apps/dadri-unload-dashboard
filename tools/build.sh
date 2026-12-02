#!/usr/bin/env bash
# Builds browser bundles that also run on older TV browsers (Chrome 58+ engines).
# Needs esbuild: npm i -g esbuild   (or set ESBUILD=/path/to/esbuild)
set -euo pipefail
cd "$(dirname "$0")/.."
ESBUILD=${ESBUILD:-esbuild}
T=chrome58
cat src/polyfills.js src/supabase.umd.js src/common.js > /tmp/_vendor.js
$ESBUILD /tmp/_vendor.js --target=$T --minify --outfile=assets/build/vendor.js --log-level=warning
$ESBUILD src/dashboard.js --target=$T --outfile=assets/build/dashboard.js --log-level=warning
$ESBUILD src/admin.js --target=$T --outfile=assets/build/admin.js --log-level=warning
python3 tools/stamp.py

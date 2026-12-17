#!/bin/bash
# Package the extension into a zip that can be uploaded to the Chrome Web Store, Edge
# Add-ons, or addons.mozilla.org (for signing), or fed to Safari's converter after unzipping.
set -euo pipefail

usage() {
    cat <<'EOF'
Usage: package.sh [-h]

Writes dist/markdown-viewer-$VERSION.zip, where $VERSION is read from manifest.json.
EOF
}

if [[ $# -gt 0 ]]; then
    usage
    [[ "$1" == "-h" || "$1" == "--help" ]] && exit 0
    exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["version"])' "${ROOT}/manifest.json")"
OUT="${ROOT}/dist/markdown-viewer-${VERSION}.zip"

mkdir -p "${ROOT}/dist"
rm -f "${OUT}"
cd "${ROOT}"
zip -r -X "${OUT}" manifest.json src vendor icons
echo "Wrote ${OUT}"

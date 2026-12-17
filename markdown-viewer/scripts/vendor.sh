#!/bin/bash
# Re-create vendor/ from the pinned npm releases below. Files are copied unmodified.
set -euo pipefail

MARKED=18.4.2
DOMPURIFY=3.5.1
HIGHLIGHT=11.13.0
KATEX=0.19.1
MERMAID=12.4.1

usage() {
    cat <<'EOF'
Usage: vendor.sh [-h]

Downloads the pinned library versions with npm and rewrites vendor/.
To upgrade a library, edit its version at the top of this script and run it.
EOF
}

if [[ $# -gt 0 ]]; then
    usage
    [[ "$1" == "-h" || "$1" == "--help" ]] && exit 0
    exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
# Built here and swapped in at the end, so a failed download leaves vendor/ untouched.
OUT="${TMP}/vendor"
trap 'rm -rf "${TMP}"' EXIT

# Prints the directory the package was unpacked into.
fetch() {
    local dir tarball
    dir="${TMP}/$(echo "$1" | tr '/@' '__')"
    mkdir -p "${dir}"
    tarball="$(cd "${dir}" && npm pack --silent "$1")"
    tar -xzf "${dir}/${tarball}" -C "${dir}"
    echo "${dir}/package"
}

mkdir -p "${OUT}/katex/fonts" "${OUT}/mermaid/chunks/mermaid.esm.min"

PKG="$(fetch "marked@${MARKED}")"
cp "${PKG}/lib/marked.umd.js" "${OUT}/"
cp "${PKG}/LICENSE" "${OUT}/LICENSE-marked.md"

PKG="$(fetch "dompurify@${DOMPURIFY}")"
cp "${PKG}/dist/purify.min.js" "${OUT}/"
cp "${PKG}/LICENSE" "${OUT}/LICENSE-dompurify.txt"

PKG="$(fetch "@highlightjs/cdn-assets@${HIGHLIGHT}")"
cp "${PKG}/highlight.min.js" "${OUT}/"
cp "${PKG}/LICENSE" "${OUT}/LICENSE-highlightjs.txt"

PKG="$(fetch "katex@${KATEX}")"
cp "${PKG}/dist/katex.min.js" "${PKG}/dist/katex.min.css" "${OUT}/katex/"
cp "${PKG}"/dist/fonts/*.woff2 "${OUT}/katex/fonts/"
cp "${PKG}/LICENSE" "${OUT}/LICENSE-katex.txt"

PKG="$(fetch "mermaid@${MERMAID}")"
cp "${PKG}/dist/mermaid.esm.min.mjs" "${OUT}/mermaid/"
cp "${PKG}"/dist/chunks/mermaid.esm.min/*.mjs "${OUT}/mermaid/chunks/mermaid.esm.min/"
cp "${PKG}/LICENSE" "${OUT}/LICENSE-mermaid.txt"
cp "${PKG}/THIRD_PARTY_NOTICES" "${OUT}/THIRD_PARTY_NOTICES-mermaid.txt"

rm -rf "${ROOT}/vendor"
mv "${OUT}" "${ROOT}/vendor"
echo "Wrote ${ROOT}/vendor"

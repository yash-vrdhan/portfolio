#!/usr/bin/env bash
# Builds Lattice (Yash's own C++ vector engine, github.com/yash-vrdhan/lattice) to WebAssembly
# and vendors the result into public/lattice/ for the in-browser retrieval.
#   LATTICE_DIR=/path/to/checkout   use a local checkout instead of cloning
#   LATTICE_REF=<tag|branch|sha>    ref to clone (default: main)
# Needs Emscripten on PATH (source emsdk_env.sh first) unless Lattice's own .emsdk exists.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/public/lattice"
REF="${LATTICE_REF:-main}"

if [ -n "${LATTICE_DIR:-}" ]; then
  SRC="$LATTICE_DIR"
  echo "Using local Lattice checkout: $SRC"
else
  SRC="$ROOT/.cache/lattice"
  mkdir -p "$ROOT/.cache"
  if [ ! -d "$SRC/.git" ]; then
    git clone https://github.com/yash-vrdhan/lattice.git "$SRC"
  fi
  git -C "$SRC" fetch --tags --prune origin
  git -C "$SRC" checkout --force "$REF" 2>/dev/null || git -C "$SRC" checkout --force "origin/$REF"
  echo "Lattice at $(git -C "$SRC" rev-parse --short HEAD) ($REF)"
fi

bash "$SRC/scripts/build_wasm.sh"

mkdir -p "$OUT"
cp "$SRC/web/dist/lattice.js"   "$OUT/lattice.js"      # Emscripten glue
cp "$SRC/web/dist/lattice.wasm" "$OUT/lattice.wasm"    # found next to the glue by name
# The JS wrapper defaults to ./dist/lattice.js; here the glue sits beside it.
sed "s#'./dist/lattice.js'#'./lattice.js'#" "$SRC/web/lattice.js" > "$OUT/lattice-api.js"
grep -q "'./lattice.js'" "$OUT/lattice-api.js" || { echo "wrapper path rewrite failed" >&2; exit 1; }

# The chunker is vendored (same code) so the index and the Lattice demo split text identically.
if ! diff -q <(tail -n +3 "$ROOT/scripts/lib/chunker.js") "$SRC/web/chunker.js" >/dev/null; then
  echo "note: Lattice's chunker.js differs from the vendored scripts/lib/chunker.js (kept the vendored one)"
fi

ls -l "$OUT"

#!/usr/bin/env bash
# Builds Egaroucid (GPL-3.0-or-later) to WebAssembly for the B1 spike (docs/plans/14-spike-b1-engine.md).
# Needs engine/build.sh's source checkout and Emscripten (brew install emscripten).
#
#   engine/wasm/build.sh [hash level, default 23] [threads: st | mt, default st]
#
# The console reserves a 2^25-entry transposition table (about 800 MB) as a static array; a phone can't, so the copy
# built here uses a smaller one. Output: engine/wasm/out/egaroucid-<threads>-h<level>.{mjs,wasm}
set -euo pipefail

HASH="${1:-23}"
MODE="${2:-st}"
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/../egaroucid/src"
WORK="$HERE/out/src-h$HASH"
OUT="$HERE/out"

[ -d "$SRC/engine" ] || { echo "no engine source: run engine/build.sh first" >&2; exit 1; }
mkdir -p "$OUT"
rm -rf "$WORK"
mkdir -p "$WORK"
cp -R "$SRC/engine" "$WORK/engine"
sed -i '' "s/constexpr int DEFAULT_HASH_LEVEL = 25;/constexpr int DEFAULT_HASH_LEVEL = $HASH;/" "$WORK/engine/hash.hpp"
grep -q "DEFAULT_HASH_LEVEL = $HASH;" "$WORK/engine/hash.hpp" || { echo "hash level patch failed" >&2; exit 1; }

# Static data is about 250 MB (evaluation and search tables) plus the transposition table, 2^level entries of 24 bytes.
INIT_MB=$(( 264 + (1 << HASH) * 24 / 1048576 ))
FLAGS=(-O3 -std=c++20 -DHAS_NO_AVX2 -DHAS_32_BIT_OS -msimd128 -I "$WORK"
  -sINITIAL_MEMORY="$INIT_MB"MB -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=2GB -sSTACK_SIZE=8MB
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sFORCE_FILESYSTEM=1
  "-sEXPORTED_FUNCTIONS=['_eg_init','_eg_values','_malloc','_free']"
  "-sEXPORTED_RUNTIME_METHODS=['FS','HEAP32','HEAPF64']")
if [ "$MODE" = mt ]; then
  # Worker threads get 64 KB of stack by default; the search recurses deeper than that. The thread pool drops
  # unfulfilled promises, which records a broken_promise exception: without exception support that aborts.
  FLAGS+=(-pthread -sPTHREAD_POOL_SIZE=navigator.hardwareConcurrency -sDEFAULT_PTHREAD_STACK_SIZE=4MB -fwasm-exceptions)
fi

em++ "${FLAGS[@]}" "$HERE/egaroucid_wasm.cpp" -o "$OUT/egaroucid-$MODE-h$HASH.mjs"
ls -la "$OUT"/egaroucid-$MODE-h$HASH.*

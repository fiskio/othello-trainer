#!/usr/bin/env bash
# Fetches and builds Egaroucid for Console (GPL-3.0) for Apple Silicon.
# Egaroucid's SIMD build targets x86 AVX2 only, so on ARM we build the Generic variant;
# the x86 build under Rosetta was far slower.
set -euo pipefail

VERSION="${EGAROUCID_VERSION:-v7.8.4}"
DIR="$(cd "$(dirname "$0")" && pwd)/egaroucid"

if [ ! -d "$DIR" ]; then
  git clone --depth 1 --branch "$VERSION" https://github.com/Nyanyan/Egaroucid.git "$DIR"
fi

cmake -S "$DIR" -B "$DIR/build-arm" -DHAS_NO_AVX2=ON -DHAS_ARM_PROCESSOR=ON -DCMAKE_BUILD_TYPE=Release
cmake --build "$DIR/build-arm" -j "$(sysctl -n hw.ncpu)"
mv "$DIR/bin/Egaroucid_for_Console.out" "$DIR/bin/egaroucid-arm"

echo "Built $DIR/bin/egaroucid-arm"
"$DIR/bin/egaroucid-arm" -version | head -1

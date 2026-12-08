#!/bin/sh
# P0 spike build (deterministic): Termux clang freestanding wasm32.
# No emscripten, no WASI, no network. Same inputs => identical bytes.
set -e
cd "$(dirname "$0")/.."
echo "mega: $(git -C ../mlh-recomp rev-parse --short HEAD)"
echo "engine: $(git -C ../engine rev-parse --short HEAD)"
mkdir -p build/vendor
cp ../mlh-recomp/gen/mega.c build/vendor/mega.c
cp ../engine/runtime.h build/vendor/runtime.h
cp ../engine/z80core.h build/vendor/z80core.h
cp ../engine/synth.h build/vendor/synth.h
cp ../engine/synth_tables.h build/vendor/synth_tables.h
cp ../engine/vdp_render.h build/vendor/vdp_render.h
clang --target=wasm32-unknown-unknown -O1 -ffreestanding -nostdlib \
  -Itools/wasm-shim -Ibuild/vendor \
  -c src/core/ml_spike.c -o build/ml_spike.o
wasm-ld --no-entry --export-all --build-id=none \
  --initial-memory=33554432 --max-memory=33554432 \
  -z stack-size=1048576 \
  build/ml_spike.o -o build/ml_spike.wasm
ls -la build/ml_spike.wasm
node tools/smoke_spike.js build/ml_spike.wasm

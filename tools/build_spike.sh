#!/bin/sh
# P0 spike build (deterministic): Termux clang freestanding wasm32.
# No emscripten, no WASI, no network. Same inputs => identical bytes.
# Sources: ../mlh-recomp + ../engine on device; vendor/ in CI (see vendor_pin.sh).
set -e
cd "$(dirname "$0")/.."
SRC_MEGA="../mlh-recomp/gen/mega.c"
SRC_ENG="../engine"
if [ -f "$SRC_MEGA" ]; then
  echo "mega: $(git -C ../mlh-recomp rev-parse --short HEAD)"
  echo "engine: $(git -C ../engine rev-parse --short HEAD)"
else
  SRC_MEGA="vendor/mega.c"
  SRC_ENG="vendor"
  echo "vendored sources:"
  cat vendor/VENDOR_PIN
fi
mkdir -p build/vendor
cp "$SRC_MEGA" build/vendor/mega.c
cp "$SRC_ENG/runtime.h" build/vendor/runtime.h
cp "$SRC_ENG/z80core.h" build/vendor/z80core.h
cp "$SRC_ENG/synth.h" build/vendor/synth.h
cp "$SRC_ENG/synth_tables.h" build/vendor/synth_tables.h
cp "$SRC_ENG/vdp_render.h" build/vendor/vdp_render.h
clang --target=wasm32-unknown-unknown -O1 -ffreestanding -nostdlib   -Itools/wasm-shim -Ibuild/vendor   -c src/core/ml_spike.c -o build/ml_spike.o
wasm-ld --no-entry --export-all --build-id=none   --initial-memory=33554432 --max-memory=33554432   -z stack-size=1048576   build/ml_spike.o -o build/ml_spike.wasm
ls -la build/ml_spike.wasm
if [ "$ML_SMOKE" != "0" ]; then node tools/smoke_spike.js build/ml_spike.wasm; fi

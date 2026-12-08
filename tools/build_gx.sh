#!/bin/sh
# GX core build (freestanding wasm32, deterministic inputs => identical bytes).
# Sources: src/core/gx-upstream (vendored) + src/core/gxport (port layer).
# Output (ignored): build/gx.wasm + build/gxobj/*.o.
set -e
cd "$(dirname "$0")/.."
UP=src/core/gx-upstream
G=src/core/gxport
S=tools/wasm-shim
OUT=build/gxobj
mkdir -p build "$OUT"
INCS=""
for d in $(find "$UP/core" -type d | grep -v libchdr); do INCS="$INCS -I$d"; done
n=0; ok=0
for f in $(find "$UP/core" -name '*.c' | grep -v 'cd_hw/' | sort); do
  n=$(expr $n + 1)
  if clang --target=wasm32-unknown-unknown -O1 -ffreestanding -nostdlib -DLSB_FIRST -DBYTE_ORDER=LITTLE_ENDIAN -DHAVE_ZLIB -DMAXROMSIZE=33554432 -DUSE_32BPP_RENDERING $INCS -I"$G" -I"$S" -c "$f" -o "$OUT/gx$n.o" > "$OUT/gx$n.err" 2>&1; then ok=$(expr $ok + 1); else echo "FAIL $f"; head -8 "$OUT/gx$n.err"; exit 1; fi
done
clang --target=wasm32-unknown-unknown -O1 -ffreestanding -nostdlib -DLSB_FIRST -DBYTE_ORDER=LITTLE_ENDIAN -DHAVE_ZLIB -DMAXROMSIZE=33554432 -DUSE_32BPP_RENDERING $INCS -I"$G" -I"$S" -c "$G/gx_support.c" -o "$OUT/gxsupport.o"
clang --target=wasm32-unknown-unknown -O1 -ffreestanding -nostdlib -DLSB_FIRST -DBYTE_ORDER=LITTLE_ENDIAN -DHAVE_ZLIB -DMAXROMSIZE=33554432 -DUSE_32BPP_RENDERING $INCS -I"$G" -I"$S" -c "$G/gx_driver.c" -o "$OUT/gxdriver.o"
wasm-ld --no-entry --export-all --build-id=none --initial-memory=67108864 --max-memory=67108864 -z stack-size=1048576 --allow-undefined "$OUT"/*.o -o build/gx.wasm
ls -la build/gx.wasm
node -e "const fs=require('fs');const m=new WebAssembly.Module(fs.readFileSync('build/gx.wasm'));const im=WebAssembly.Module.imports(m).map(i=>i.name).sort();console.log('IMPORTS:'+JSON.stringify(im));if(JSON.stringify(im)!==JSON.stringify(['cos','exp','floor','log','pow','sin'])){console.error('BAD-IMPORTS');process.exit(1);}console.log('GX-BUILD-OK core='+"$ok"+'/'+"$n");"

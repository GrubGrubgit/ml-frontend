#!/bin/sh
# Pin lift+engine sources into vendor/ for hermetic cloud builds.
# Device builds prefer ../mlh-recomp + ../engine; CI (no siblings) uses vendor/.
# usage: sh tools/vendor_pin.sh   (commit vendor/ after green gates)
set -e
cd "$(dirname "$0")/.."
mkdir -p vendor
cp ../mlh-recomp/gen/mega.c vendor/mega.c
for h in runtime.h z80core.h synth.h synth_tables.h vdp_render.h; do cp ../engine/$h vendor/$h; done
git -C ../mlh-recomp rev-parse HEAD > vendor/VENDOR_PIN
git -C ../engine rev-parse HEAD >> vendor/VENDOR_PIN
cat vendor/VENDOR_PIN
ls -la vendor/

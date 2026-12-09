#!/bin/sh
# ML single gate (NES-style). Usage: sh tools/gate.sh
cd frontend 2>/dev/null; true
fail=0
run() { desc=$1; shift; echo --- $desc; if $@ >> work/gate.log 2>&1; then echo GREEN $desc; else echo RED $desc; fail=1; tail -5 work/gate.log; fi }
rm -f work/gate.log
for t in test_input test_movie test_pack test_debug test_rom test_tweaks test_gx test_xcore; do if [ -f tools/$t.js ]; then run $t node tools/$t.js; fi; done
run wasm-smoke node tools/wasm-smoke.js
run spike node tools/smoke_spike.js
run f1642 node tools/f1642_gate.js
if [ $fail -eq 0 ]; then echo GATE-GREEN; else echo GATE-RED; fi
exit $fail

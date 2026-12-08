#!/bin/sh
# P5 headless loop: serve, drive headless Chromium via WebDriver (real waits),
# gate console errors, screenshot to work/, expect a marker in the title.
# usage: ML_PAGE=index.html?auto=1 ML_SHOT=work/shot-p5.png ML_MARK=ML-P5-READY sh tools/headless.sh
set -e
MLROOT=/data/data/com.termux/files/home/storage/AiAgent/mutant-league/frontend
cd "$MLROOT"
if [ -z "$ML_PAGE" ]; then PAGE="index.html?auto=1"; else PAGE="$ML_PAGE"; fi
if [ -z "$ML_SHOT" ]; then SHOT="work/shot-p5.png"; else SHOT="$ML_SHOT"; fi
if [ -z "$ML_MARK" ]; then MARK="ML-P5-READY"; else MARK="$ML_MARK"; fi
if [ -z "$ML_TIMEOUT" ]; then TIMEOUT="90000"; else TIMEOUT="$ML_TIMEOUT"; fi
node tools/serve.js &
SRV=$!
PROF="$MLROOT/work/chrome-prof-$$"
export PROFILE="$PROF"
cleanup() { kill $SRV 2>/dev/null || true; pkill -f "[c]hrome-prof-$$" 2>/dev/null || true; sleep 1; rm -rf "$PROF" 2>/dev/null || true; }
trap cleanup EXIT
sleep 1
node tools/wd.js "http://127.0.0.1:8901/$PAGE" "$SHOT" "$MARK" "$TIMEOUT"

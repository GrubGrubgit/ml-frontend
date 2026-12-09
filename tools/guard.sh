#!/bin/sh
# disk-guard preflight (NES parity): refuses when /data is under 6GB free.
# Usage: sh tools/guard.sh [MIN_GB]
MIN_GB=${1:-6}
FREE_KB=$(df /data 2>/dev/null | awk "NR==2 {print \$4}")
if [ -z "$FREE_KB" ]; then echo "guard: cannot read /data free space" >&2; exit 1; fi
FREE_GB=$((FREE_KB / 1024 / 1024))
if [ "$FREE_GB" -lt "$MIN_GB" ]; then echo "guard: REFUSING to run - /data has ${FREE_GB}GB free, need ${MIN_GB}GB" >&2; exit 1; fi
echo "guard: OK - /data has ${FREE_GB}GB free (>= ${MIN_GB}GB)"

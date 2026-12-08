#!/usr/bin/env bash
# Hook launcher: use python3 where it exists, else the Windows `py` launcher.
if command -v python3 >/dev/null 2>&1; then exec python3 "$@"
elif command -v py >/dev/null 2>&1; then exec py -3 "$@"
else exec python "$@"
fi

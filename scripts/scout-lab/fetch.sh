#!/usr/bin/env bash
# Downloads the raw Scout Lab source (never edited, never committed).
# Pappalardo et al., "A public data set of spatio-temporal match events in soccer
# competitions", Scientific Data 6:236 (2019). Licence: CC BY 4.0.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/../.." && pwd)/data/scout-lab/raw"
mkdir -p "$DIR"
get() { [ -s "$DIR/$2" ] || curl -fsSL -o "$DIR/$2" "https://ndownloader.figshare.com/files/$1"; }
get 14464685 events.zip
get 14464622 matches.zip
get 15073721 players.json
get 15073697 teams.json
python3 - "$DIR/events.zip" <<'PY'
import hashlib, sys
got = hashlib.md5(open(sys.argv[1], 'rb').read()).hexdigest()
assert got == '7c20e8647e7eda58d7838a0c7b1ec6ab', f'events.zip checksum mismatch: {got}'
PY
echo "raw data ready in $DIR"

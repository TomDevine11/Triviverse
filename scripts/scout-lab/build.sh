#!/usr/bin/env bash
# Rebuilds every Scout Lab dataset from the raw source: npm run build:scout-lab
set -euo pipefail
cd "$(dirname "$0")/../.."
VENV="${SCOUTLAB_VENV:-$HOME/.cache/scoutlab-venv}"
[ -x "$VENV/bin/python" ] || { python3 -m venv "$VENV" && "$VENV/bin/pip" install -q -r scripts/scout-lab/requirements.txt; }
bash scripts/scout-lab/fetch.sh
"$VENV/bin/python" -W ignore -m pytest -q scripts/scout-lab
"$VENV/bin/python" -W ignore scripts/scout-lab/build_dataset.py
"$VENV/bin/python" -W ignore scripts/scout-lab/build_models.py
npx vitest run test/scoutlab.test.js

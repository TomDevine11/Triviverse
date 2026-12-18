#!/usr/bin/env bash
# Rebuilds every Scout Lab file in src/scoutlab/data from the local TheStatsAPI archive:
#   npm run build:scout-lab            (SCOUTLAB_DB overrides the archive path)
# The archive is a private SQLite file that is never committed; only derived, per-player
# summaries are published (see docs/scout-lab.md for the licence position).
set -euo pipefail
cd "$(dirname "$0")/../.."
VENV="${SCOUTLAB_VENV:-$HOME/.cache/scoutlab-venv}"
[ -x "$VENV/bin/python" ] || { python3 -m venv "$VENV" && "$VENV/bin/pip" install -q -r scripts/scout-lab/requirements.txt; }
"$VENV/bin/python" -W ignore scripts/scout-lab/build_lab.py "$@"
"$VENV/bin/python" -W ignore scripts/scout-lab/build_teams.py
# Recruitment Lab: link players to Transfermarkt (TM_DATA overrides the local cache path), then
# roles, market values, contracts, transfers, squad audits and the parity fixtures.
"$VENV/bin/python" -W ignore scripts/scout-lab/crosswalk.py
"$VENV/bin/python" -W ignore scripts/scout-lab/build_recruit.py
npx vitest run test/scoutlab.test.js test/scoutlab-teams.test.js test/scoutlab-recruit.test.js

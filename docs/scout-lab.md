# Scout Lab

Football analytics at `/scout-lab`, separate from the games. Code: `src/scoutlab`. Pipeline: `scripts/scout-lab`.

**Status: unlisted.** Pages work but carry `noindex`, are not in the sitemap and nothing links to them. Launch = set `LISTED = true` in `src/scoutlab/seo.js` and add a link. That is Tom's call.

## Pages

| Route | What |
|---|---|
| `/scout-lab` | Landing: live "who plays like" demo, coverage, findings computed from the data, mini profile/map/scatter, trust notes |
| `/scout-lab/players/:pid?season=` | Profile: season chips, fingerprint, closest seasons, every stat with percentiles, career chart, shot map, heatmap |
| `/scout-lab/similar?player=&vs=` | Nearest-neighbour search with emphasis, method, league, era, position, age, minutes; head-to-head comparison |
| `/scout-lab/types?season=` | K-Means player types per league-season, with replay and "why this group" |
| `/scout-lab/explore?season=&x=&y=` | Scatter of any two stats, correlation, outliers |

`/scout-lab/similarity` and `/scout-lab/archetypes` redirect to the new routes.

## Data

**Source: TheStatsAPI** (paid Starter plan, downloaded Dec 2026 into a private SQLite archive outside the repo: `~/Desktop/scout-lab-private/data/tsa/football.sqlite`). **TheStatsAPI confirmed in writing to Tom that public use on an ad-supported site is fine** (Dec 2026; Tom holds the email). We still never republish the raw database: the site ships only derived per-player summaries (per-90 values, percentiles, standard scores, binned heatmaps, each player's own shots), loaded one player shard or league-season at a time.

Coverage: top five leagues. Premier League from 2014/15, La Liga, Serie A, Bundesliga and Ligue 1 from 2020/21 (41 league-seasons). xG/xA exist from 2022/23 only and are shown, never used for matching. Heatmaps: PL from 2018/19 plus some recent seasons elsewhere (gaps confirmed as missing at the source).

**Never in this repo:** StatsBomb data (licence bars commercial use; the private 2015/16 lab stays local), the TheStatsAPI key, or the raw archive. The retired Wyscout 2017/18 pipeline is in git history (before Dec 2026).

Identity (fame ranking for the landing page's examples) uses the repo's canonical Transfermarkt registry.

## Pipeline

`npm run build:scout-lab` → `scripts/scout-lab/build_lab.py` (about 8 minutes; `--home` rebuilds only `home.json`), then the vitest suite.

- `catalogue.py` is the only place a statistic is defined (23 metrics in 6 dimensions, plus 4 extras). The site shows those definitions.
- Outputs in `src/scoutlab/data/`: `index.json` (every player-season with 600+ minutes and its quantised standard scores), `players/NNN.json` (256 shards by CRC-32 of the player id), `arch/<season>-<league>.json` (K-Means models), `home.json`.
- Nearest neighbours and K-Means run in the browser because weights change live. Python exports its answers (`test/fixtures/scoutlab-neighbours.json`, the arch files) and `test/scoutlab.test.js` requires an exact match. K-Means is fitted on the same rounded numbers the browser receives, so the replay can't drift.

## Method choices

- Standard scores are computed **within each league-season**, against its regulars (900+ minutes), clipped at ±3. That makes seasons and leagues comparable in style, not in level.
- **City-block distance is the default**, cosine is the alternative. Score = 100 × (1 − gap ÷ average random gap).
- **Each dimension counts equally**, not each stat.
- Tackles, interceptions and clearances are adjusted for opposition possession. Goalkeepers are excluded.
- "Bad" stats (dispossessed, dribbled past, fouls) are turned round for fingerprints only.
- Rates below a minimum sample are null and drop out of the distance; K-Means uses the median.
- Blind test (2024/25, odd v even matches, all five leagues, 1,382 half-seasons): own other half found first 21.4%, top five 42.8%, chance 0.07%. Typical self-score 51.

## Known data caveats

Positions come from the provider (some are odd, e.g. Sabitzer as a defender). Ball recoveries are mostly missing outside the PL. Managers on old matches are unreliable, so none are shown.

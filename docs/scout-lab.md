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
| `/scout-lab/teams?team=&q=&club=&color=` | Team style map: every team-season placed by style, colour by league/season/finish, filters, club trail, "Show the unusual", 7 discovery questions |
| `/scout-lab/teams/:tid?season=` | Team profile: fingerprint, set pieces, closest team-seasons (style / style and strength), league position by match, stats with percentiles, finishing luck, halves, shot maps, squad, season by season |
| `/scout-lab/teams/compare?a=&b=` | Two team-seasons side by side: level strip, overlaid fingerprints, why they match, every stat |

Navigation: Discover · Players (Similar players, Player types, Stat explorer, at their old URLs) · Teams. The global search finds clubs as well as players. Team-profile URLs are served by the worker (`APP_ROUTE` in `worker/index.js` and `run_worker_first` in `wrangler.jsonc`).

`/scout-lab/similarity` and `/scout-lab/archetypes` redirect to the new routes.

## Data

**Source: TheStatsAPI** (paid Starter plan, downloaded Dec 2026 into a private SQLite archive outside the repo: `~/Desktop/scout-lab-private/data/tsa/football.sqlite`). **TheStatsAPI confirmed in writing to Tom that public use on an ad-supported site is fine** (Dec 2026; Tom holds the email). We still never republish the raw database: the site ships only derived per-player summaries (per-90 values, percentiles, standard scores, binned heatmaps, each player's own shots), loaded one player shard or league-season at a time.

Coverage: top five leagues. Premier League from 2014/15, La Liga, Serie A, Bundesliga and Ligue 1 from 2020/21. **Premier League 2014/15 is partial**: player stats exist for only 80 of its 380 matches, so it is excluded from every player calculation (40 league-seasons for players) and kept for team data where that is complete. A league-season is partial when fewer than 90% of its fixtures have usable player stats (`season_coverage` in `build_lab.py`). The homepage counts usable matches (13,445) and appearances (404,371), not fixtures. xG/xA exist from 2022/23 only and are shown, never used for matching. Heatmaps: PL from 2018/19 plus some recent seasons elsewhere (gaps confirmed as missing at the source).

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

## Team Lab

`scripts/scout-lab/build_teams.py` (runs after `build_lab.py`; about a minute) writes `src/scoutlab/data/teams/`:
`index.json` (every team-season: record, standard scores, dimension scores, map position, nearest neighbours, unusualness, style change, finishing luck, halves; plus the discovery questions and method metadata), `<teamId>.json` (one per club: per-season values, percentiles, match series, squad), `shots/<season>-<league>.json` (every team's shots for a league-season, loaded once for both shot maps), `clubs.json`, `demo.json`; and `data/crests.json` (crest aliases, moved out of the UI). It also writes `test/fixtures/scoutlab-teams.json`, which the browser engine must reproduce.

- **Membership** comes from the league tables; only regular-season matches between members count (798 team-seasons; play-offs excluded). Team ids are TheStatsAPI's.
- **18 style stats in 6 dimensions** (control, directness, chances, shot quality, defending, duels), per match, standardised within each league-season (ddof 0), clipped at ±3. Defensive actions are adjusted for opponent possession. A stat counts only if the source covers 90% of the team's matches; otherwise it is null and drops out of distances and dimension scores. Set-piece reliance is shown separately and not used in matching.
- **Quality** (points per match, goal difference per match, shot share) is kept apart from style. "Style and strength" adds it at 1/7 of the weight.
- **xG** is the provider's, from 2022/23 only, never estimated and never used for matching. Before 2022/23, finishing is judged against big chances and shots in the box.
- **Similarity**: city-block over standard scores (rounded to 1/20, as shipped), each dimension equal; score = 100 × (1 − gap ÷ mean gap of all pairs). Neighbours are other clubs only. Unusualness = mean gap to the five nearest. Style change = gap to the club's previous season.
- **Map**: PCA of the six dimension scores (84% of the variance; 66% across, 18% up).
- **Discovery questions** use completed seasons only: part-season averages swing too much to rank.
- The season in progress is shown hollow and ranked only from 10 matches.

Checks asserted by the pipeline and the tests: results reproduce every official table (4 team-seasons are missing one fixture at the source and 2 had Union Berlin v Bochum, Dec 2024, awarded after the match; both cases are shown on the profile); goals by half from shots equal the half-time scores in all 8,708 checked team-matches; shot maps exclude shootouts and own goals.

Decisions and limits:
- **Premier League 2014/15 is not on the map**: the provider recorded shots for 80 matches and big chances, interceptions and aerials for 5. Its table, results and possession are shown.
- PL 2015/16 and 2017/18 lack big chances, final-third entries, interceptions and aerials: those are blank, not zero.
- **Dribble success % can't be computed**: the provider's team "dribbles percentage" column holds completed dribbles, and attempts aren't recorded, so the stat is dribbles completed per match. Its aerial and ground duel "percentage" columns are counts too; win rates are home ÷ (home + away).
- Own-goal shots are filed under the benefiting team: counted in goals, left off shot maps. First-half stoppage time is minute 45.
- Shots are stored per league-season (one file loads both the team's and its opponents' shots).
- The position chart ranks by points, goal difference and goals; it ignores mid-season deductions and head-to-head tie-breaks.

## Known data caveats

Positions come from the provider (some are odd, e.g. Sabitzer as a defender). Ball recoveries are mostly missing outside the PL. Managers on old matches are unreliable, so none are shown.

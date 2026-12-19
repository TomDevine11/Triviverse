# Scout Lab

Football analytics at `/scout-lab`, separate from the games. Code: `src/scoutlab`. Pipeline: `scripts/scout-lab`.

**Status: unlisted.** Pages work but carry `noindex`, are not in the sitemap and nothing links to them. Launch = set `LISTED = true` in `src/scoutlab/seo.js` and add a link. That is Tom's call.

## Pages

- `/scout-lab/ask`: Ask Scout Lab, a question box that writes an analytical report (see below).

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
| `/scout-lab/recruitment` | Recruitment Lab hub: the four tools, shortlist, coverage and method notes |
| `/scout-lab/recruitment/replace?player=&role=&dest=` | Replacement Finder: role, budget, age band and preference, current leagues, minutes, contract, destination club, five adjustable weights; explained candidate cards |
| `/scout-lab/recruitment/younger?player=` | Find the younger version: current players at the star's age that season, plus historical look-alikes and what happened next |
| `/scout-lab/recruitment/market?view=` | Output vs estimated value: four views, filters, cross-validated model |
| `/scout-lab/recruitment/squad?club=` | Squad audit for every current club: typed findings, squad by position, who carried last season |
| `/scout-lab/recruitment/shortlist` | Saved players (browser localStorage only), notes, compare two |

Navigation: Discover · Players (Similar players, Player types, Stat explorer, at their old URLs) · Teams · Recruitment. Recruitment pages use query parameters only, so they need no worker route. The global search finds clubs as well as players. Team-profile URLs are served by the worker (`APP_ROUTE` in `worker/index.js` and `run_worker_first` in `wrangler.jsonc`).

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

## Recruitment Lab

Built by `scripts/scout-lab/crosswalk.py` then `scripts/scout-lab/build_recruit.py` (both run by `npm run build:scout-lab` after the team build; they also need the local Transfermarkt cache, `TM_DATA`, default `~/Desktop/football501/data/pl-history`, never committed). Browser engine: `src/scoutlab/recruit.js`. Tests: `test/scoutlab-recruit.test.js` (the browser must reproduce Python's role scores, performance percentiles, replacement rankings and market predictions from `test/fixtures/scoutlab-recruit.json`), `e2e/scout-lab-recruit.spec.js`.

**Identity (crosswalk).** TheStatsAPI players are linked to Transfermarkt ids through matched clubs (158, by shared players across seasons) and then per player on name similarity (accent-folded, token-order-free), seasons and clubs in common, nationality and date of birth (±1 day: TheStatsAPI stores some a day early). A date-of-birth conflict never matches. *High*: strong name with support, or name plus matching date of birth. *Medium*: good name, little support. *Ambiguous*: two candidates too close, or two players claiming one Transfermarkt id. Ambiguous and unmatched players get no Transfermarkt data rather than a guess. Results (Dec 2026): 7,864 players, 7,448 high, 124 medium, 51 ambiguous, 241 unmatched; of the 2,944 current squad players, 2,717 linked. Hold-out: every one of 2,078 confident matches with a Transfermarkt date of birth (Premier League only) agrees. Output: `data/scout-lab/crosswalk.json`.

**Unified data** (`src/scoutlab/data/recruit/`). `index.json`: per player-season role, second role, confidence, fits for all 13 roles, performance in role, team-season, heatmap width/height; per player date of birth, age now, estimated market value, contract end, current club, foot, Transfermarkt id and link confidence; the market model and predictions. `tm/NN.json` (64 shards): each linked player's transfers (date, from, to, kind, fee, estimated value at the time) and Transfermarkt career by season including the Champions League. `squads/<tid>.json`: one per current club. **Estimated value, transfer fee and contract are separate fields everywhere.** A fee is only a fee when Transfermarkt reports a paid amount (`paid`, `loanfee`, or `free` = 0); loans, ends of loan and undisclosed fees have no fee, never a zero. Values are a single snapshot (18 Dec 2026). Stats are league matches only, so nothing is double-counted across competitions.

**Roles.** Thirteen: stopper and ball-playing centre-back; defensive and attacking full-back; ball-winner, deep playmaker, box-to-box, attacking midfielder; winger; inside forward, target forward, box striker, creative forward. A role is a signed list of standard scores; fit = their mean, computed against the player's position group (D/M/F) in his own league-season, plus heatmap width and height where a heatmap exists. Confidence: clear when the best role leads by 0.5+, likely 0.25+, else mixed; one step down under 900 minutes or for a width-defined role without a heatmap; "no strong role" when even the best fit is below 0.2. About 26% read clear, 29% likely, 38% mixed. Performance in role = mean percentile on the role's key numbers among that role's regulars across all five leagues, from per-role histograms.

**Replacement ranking.** Pool: current squad players, each judged on his latest 2025/26 or 2026/27 season above the minutes threshold; eligible if his fit for the chosen role is at least 0. Five components out of 100: role and style (mean of role-mix similarity and whole-profile similarity), performance in role, age against the chosen band (20 off per year outside), affordability (against the budget, or the target's value on a log scale), team context (Team Lab style similarity between his team and the destination, or the target's team). The overall is the weighted mean of the components that exist (default weights 3/3/1/2/1); a missing component drops out instead of counting as zero. Filters (budget, age, current league, contract) are hard. Ties break on id, so the order is reproducible.

**Younger version.** Same 23 standard scores and the same similarity as Similar players, restricted to current players within ±1 year (adjustable) of the star's age in the chosen season. Historical look-alikes come from seasons at least two before the current one, so their next seasons are known; the page says how many had a 1,800-minute season within two years, as a floor (seasons outside our coverage are invisible).

**Market model.** Ordinary least squares on log(estimated value) with performance in role, minutes share, age and age², contract years left (capped at 5) and a no-contract flag, team points per match (shrunk toward 1.4 by matches played for the season in progress), league and role. 1,338 current regulars; five-fold cross-validated (folds by player id): R² 0.74, typical error a factor of 1.8. The page shows the ratio of estimate to prediction and never calls a player under- or overvalued; gaps of 10× or more are shown as "10×+" and flagged as likely stale estimates.

**Squad audit.** Per current club: depth (players per position family with a 600-minute 2025/26-or-later season, against the bottom quarter of all squads), individual (first choice below the 30th percentile in his role), drop-off (best alternative 25+ points behind), reliance (one player with 30%+ of last season's goals or assists), departures (last season's regulars who have left) and style (a Team Lab dimension 0.75+ above the league while the relevant first choice is below the 30th percentile on the stat that style leans on). Goalkeepers aren't covered.

**Known limitations.** Mixed roles are common because many players genuinely do two jobs; corner and free-kick takers can read as wingers on crosses. Heatmaps are missing for many non-Premier-League seasons. League level isn't modelled. Transfermarkt dates of birth exist for the Premier League only, so the identity hold-out covers PL players. Estimated values are the provider's single snapshot.

## Ask Scout Lab (question → report)

`/scout-lab/ask?q=…` turns a typed question into an analytical report. **No language model and
no paid API**: the pipeline is deterministic and runs in the browser.

1. **Parse** (`src/scoutlab/ask/parse.js`, vocabulary in `lexicon.js`): players (full name,
   surname, typo-tolerant with the reading stated), clubs and nicknames, seasons ("2025/26",
   "25/26", "last season", bare years), leagues, ages ("at 23", "under 23" = 22 or younger),
   budgets, positions, metrics and intent cues. Unknown capitalised names are flagged, not guessed.
2. **Interpret** (`intents.js`): every intent scores itself against the parse; the best wins and
   builds a plan `{ intent, params, assumptions }`. Unsupported topics (goalkeepers, injuries,
   predictions…) get an honest refusal with answerable suggestions. Follow-ups ("what about
   Arsenal") merge into the previous plan. Adding an intent = one registry entry + a report builder.
3. **Execute** (`playerReports.js`, `teamReports.js`, `recruitReports.js`): loads only the data
   the intent declares (`needs`) and returns a report spec: headline, standfirst, assumptions,
   confidence, blocks (stats, findings, figure, table, contrast, text), method, limits, related
   questions, links and adjustable controls. Specs hold data and format keys, never components.
4. **Render** (`Report.jsx`): every figure goes through the shared viz system with an
   explanation and export. Controls write `p.<key>=` to the URL, so adjusted reports are shareable.

An LLM interpretation layer could later replace step 2 only (text → plan); execution and
rendering would stay unchanged, so numbers would still come only from the data.

Intents: player.similar, player.atAge, player.compare, player.development, players.rank,
players.outlier, players.improved, market.value, teams.unusual, teams.luck, team.change,
team.halves, team.style, team.similar, recruit.sign. Tests: `test/scoutlab-ask.test.js`,
`e2e/scout-lab-ask.spec.js`.

## Visualisation system (`src/scoutlab/viz/`)

- `scale.js`: scales, nice ticks, quantiles, KDE, beeswarm layout, Pearson/Spearman, least
  squares, weighted 2D PCA (deterministic), label placement, formatters. Pure, unit-tested.
- `Figure.jsx`: the frame every important chart sits in: eyebrow, title, subtitle, legend,
  "How to read this" (what it shows / compared with / units / how to read / limits), source,
  export menu, loading and empty states, tooltips.
- `exporter.js`: PNG (2×) or SVG in landscape 1600×900, square 1080×1080 or vertical 1080×1350,
  with editable title and subtitle and optional Triviverse Scout Lab branding. The page's own
  SVG (`svg[data-chart]`) is inlined and recomposed, so exports are always drawn from the data.
- Charts: `EmbeddingMap` (zoom/pan, search, ranked neighbours, map-agreement honesty note),
  `DistributionRows` and `Beeswarm`, `RankedBars`, `Dumbbell`, `Trajectory` (and small
  multiples on a shared scale), `ParallelCoords`, `CorrMatrix`; `charts/Scatter` gained
  responsive sizing, trend line with r, y = x diagonal, reference lines and tooltips.
- Motion uses `lab-*` classes and is switched off under `prefers-reduced-motion`.

## Known data caveats

Positions come from the provider (some are odd, e.g. Sabitzer as a defender). Ball recoveries are mostly missing outside the PL. Managers on old matches are unreliable, so none are shown.

## Content Studio (`/scout-lab/studio`, `src/scoutlab/studio/`)

Turns a Scout Lab finding into a TikTok/Reels video (1080×1920), a YouTube video (1920×1080) or an
Instagram carousel (1080×1350 PNG slides). Everything runs in the browser: no server, no AI
service, nothing uploaded.

**Flow.** A page's *Create content* button (`CreateContent.jsx`) links to the Studio with a plan
of ids and seasons (`context.js` → `plans.*`), or a question. The Studio runs the same Ask
analysis (`ask/intents.js` `execute`), so content is built from exactly what the page shows.
`storyboard.js` turns the report into a concept (title, hook, description, CTA) and scenes:
Hook → Context → Method → Discovery → Evidence ×2 → Interpretation → Conclusion. It is
deterministic and only rearranges and shortens report text (`brief` keeps whole sentences);
every number on screen comes from the report. Each scene is tagged measured / derived /
modelled / interpretation. Templates: Player breakdown, Player comparison, Team identity,
Recruitment discovery, Data story (`TEMPLATES`, chosen by intent).

**Entry points:** player profile, team profile, team comparison, similarity (closest matches,
and the head to head), find a replacement, squad audit (who to sign), market, every Ask report
(header) and every report chart (*Make a video of this*, which leads the evidence with that chart).

**Rendering.** One canvas renderer for everything: `render.js` `drawFrame(g, sb, format, t)` is a
pure function of time, so the preview, PNG slides and the MP4 are identical. Painters in
`draw.js` (bars, dumbbell, radar, strips, line, scatter, map, pitch, list, card, steps, bigstat,
outro) animate as count-ups, growing bars, line draws, progressive dots and camera zooms.
`visuals.js` converts report chart specs to scene visuals. `formats.js` holds sizes and safe
areas (Reels keeps clear of TikTok/Instagram's top tabs, right-hand buttons and bottom caption).

**Export.** `exporter.js`: MP4 via WebCodecs `VideoEncoder` (H.264, 30 fps, keyframe every 2 s,
~9 Mbps) and `mp4-muxer` (MIT, ~40 KB, loaded only on export). Audio: user recordings (full
track, or a clip per scene that moves with its scene) mixed in an `OfflineAudioContext` and
encoded to AAC (Opus fallback). PNG via `canvas.toBlob`; the carousel ZIP is a stored ZIP
written in `zip.js` (no dependency). Considered and rejected: Remotion (company licence and
server rendering), ffmpeg.wasm (GPL builds, ~30 MB), mediabunny (MPL, larger).

**Narration.** Captions carry the narration, so videos work silent. Recorded audio is optional.
Browser speech synthesis is preview-only and never exported (it can't be captured reliably).
A TTS provider could be added later by producing an `AudioBuffer` per scene and passing it as
a scene clip: the mixer already handles that.

**Edits** (`edit.js`, pure functions) are kept in `localStorage` per context
(`scoutlab.studio.v1:*`); *Reset to generated* discards them.

**Limits.** MP4 export needs WebCodecs (current Chrome, Edge, Safari 17+, Firefox 130+); where
missing, slides still work. A ~50 s video renders in about 7–15 s on a laptop, longer on phones.
No automated voiceover in exports. No photos or club badges are drawn (none are licensed for
this use). Tests: `test/scoutlab-studio.test.js`, `e2e/scout-lab-studio.spec.js`.

## Launch and growth

Launched 2026-12-18. Generated player, similar and club pages, crawler policy, share images, analytics and the growth report are described in [scout-lab-growth.md](scout-lab-growth.md). Post ideas: `npm run scout-lab-ideas` → `docs/scout-lab-ideas.md`.

## Ask: AI reading (test phase, local only)

Started 2026-12-19 at Tom's request: try whether an AI reading of questions lets Ask answer
almost anything the data can, without any production cost or API account.

- **How it works.** The language model only *reads* the question. It returns a structured
  reading: a ready-made analysis plus players, clubs, seasons and filters, or a custom query.
  `src/scoutlab/ask/ai.js` turns that into the same plan the rule-based parser makes,
  resolving every name against our catalogue, and the engine runs it. The model never sees
  the data and never produces a number.
- **The general query.** `src/scoutlab/ask/query.js` (intent `players.query`) can:
  - filter by season or "any season", league, position group, playing role, age, club and minutes;
  - set stat conditions (percentile against peers, or exact totals);
  - rank by one stat's exact value, or by a blend of percentiles;
  - top up short lists with near-fits, labelled with the condition each misses.
- **Where it runs.** `npm run dev:ask-ai` starts the dev server with the reading switched on
  (`SCOUTLAB_AI=1`).
  - **Model.** Claude Haiku via `claude -p`, on Tom's signed-in Claude Code subscription:
    no API key, and no bill beyond the subscription.
  - **Limits.** There is a daily cap of 150 readings (`SCOUTLAB_AI_CAP`). Readings are only
    accepted from the local page. Every call is logged to `.scoutlab-ai/log.jsonl` (git-ignored).
  - **When the AI takes over.** It reads questions the rules can't place or only half-read.
    The "Use AI for every question" switch sends every question to it.
- **Evaluation.** `npm run ask-ai-eval` runs 22 test questions end to end (one Haiku call each).
  First run: 15 reports and 6 honest refusals, one prompt gap, since fixed.
- **Not in production.** `import.meta.env.DEV` gates it. The built bundle contains neither the
  prompt nor the endpoint (checked). Going live would mean a server endpoint, an API key, rate
  limits and a spending cap, which is Tom's decision.

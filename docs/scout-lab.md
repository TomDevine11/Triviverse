# Scout Lab

Football analytics experiments at `/scout-lab`, separate from the games. Code: `src/scoutlab`. Pipeline: `scripts/scout-lab`.

**Status: unlisted.** Pages work but carry `noindex`, are not in the sitemap and nothing links to them. Launch = set `LISTED = true` in `src/scoutlab/seo.js` and add a link.

## Data

| Source | Covers | Commercial use | Decision |
|---|---|---|---|
| Wyscout events, Pappalardo et al. 2019 ([figshare](https://doi.org/10.6084/m9.figshare.c.4415000)) | PL 2017/18, every event | Yes, CC BY 4.0 (stated in the paper's Data Records) | **Used** |
| StatsBomb Open Data | PL 2015/16 and Arsenal 2003/04 | No: agreement 1.2.2 bars commercial use of the data "or any analysis derived" | Rejected |
| FBref | Basic stats only; Opta data removed January 2026 | Blocked to automated access | Rejected |
| premierleague.com / FPL API | Current season | No: site terms bar commercial use and building databases | Rejected |
| Understat | 2014 on, attacking only | No licence found; site was down 2026-12-16 | Not used |
| Kaggle FBref/Opta copies | Various | The uploader's licence doesn't cover Opta's data | Rejected |

Identity (names, club history, 2026/27 club) comes from the repo's canonical Transfermarkt records. CC BY requires the credit on the overview page: keep it.

## Pipeline

`npm run build:scout-lab` does everything (first run makes a Python venv and downloads 77 MB).

raw (`data/scout-lab/raw`, git-ignored) → `build_dataset.py` → `data/scout-lab/*.csv`, `quality.json` → `build_models.py` → `src/scoutlab/data/*.json`

- `metrics.py` is the only place a statistic is defined. The site shows those definitions.
- Nearest neighbours and K-Means run in the browser, because weights change live. Python exports scikit-learn's answers and `test/scoutlab.test.js` requires an exact match.

**Adding a season:** put its events through `events.py`'s column format, then give each record a season id. `zVector` should keep using one reference scale across seasons, or scores stop being comparable. Don't mix providers without checking that definitions match: "interception" and "key pass" differ between them.

## Method choices

- **Average gap (city-block) is the default**, cosine is the alternative. In the blind split-half test they tie (47.5% and 47.9% found first; Euclidean 45.3%). City-block was chosen because its parts add up, so every score can be itemised.
- **StandardScaler, clipped at ±3.** RobustScaler was no better overall.
- **Each dimension counts equally**, not each stat, so areas with more stats don't dominate.
- Defensive volumes are adjusted for opposition possession. Goalkeepers are excluded.
- Rates below a minimum sample are null and drop out of the distance. K-Means can't skip them, so it uses the median.

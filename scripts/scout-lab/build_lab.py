"""TheStatsAPI database -> everything the Scout Lab site loads (src/scoutlab/data/).

  index.json         every player-season (600+ league minutes): identity + standard scores
  players/NN.json    256 shards: per-season stats, percentiles, shots, heatmaps, by player
  arch/<id>.json     K-Means + PCA for one league-season, for the player-type map
  home.json          landing page: discoveries, coverage, hero examples
  fixtures.json      scikit-learn's answers, which test/scoutlab.test.js checks the browser against

The database is private (not in the repo): SCOUTLAB_DB, default
~/Desktop/scout-lab-private/data/tsa/football.sqlite. Only derived numbers are written out.
Missing stays missing: a rate without enough attempts is null, never zero.
"""
import json
import math
import os
import sqlite3
import sys
import zlib
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from catalogue import DIMENSIONS, EXTRAS, KEYS, METRICS  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/scoutlab/data"
DB = Path(os.environ.get("SCOUTLAB_DB", Path.home() / "Desktop/scout-lab-private/data/tsa/football.sqlite"))
LEAGUES = {"comp_3039": "Premier League", "comp_8814": "La Liga", "comp_5840": "Serie A", "comp_4643": "Bundesliga", "comp_0256": "Ligue 1"}
SHORT = {"Premier League": "PL", "La Liga": "LL", "Serie A": "SA", "Bundesliga": "BL", "Ligue 1": "L1"}
REF_MIN, SHOW_MIN, CLIP, QZ = 900, 600, 3.0, 20  # z stored as round(z * QZ)
DIM_OF = {x["key"]: x["dim"] for x in METRICS}
N_DIM = {d: sum(v == d for v in DIM_OF.values()) for d, _, _ in DIMENSIONS}
WEIGHTS = np.array([1 / N_DIM[DIM_OF[k]] / len(DIMENSIONS) for k in KEYS])
NSHARD = 256
PITCH_X, PITCH_Y = 105, 68


def shard_of(pid):
    return zlib.crc32(pid.encode()) % NSHARD


def label(year):  # '14/15' -> '2014/15'
    return f"20{year[:2]}/{year[3:]}"


# A usable appearance: the player was on the pitch and the provider recorded his match stats.
# Rows with minutes but no passes or touches are line-up entries without numbers.
USABLE = "p.minutes_played > 0 and p.passing_total_passes is not null and p.general_touches is not null"
PARTIAL_SHARE = 0.9  # a league-season whose matches have player stats for fewer than this share of fixtures


def season_coverage(db):
    """Fixtures and matches with usable player stats per league-season, straight from the archive."""
    ph = ",".join("?" * len(LEAGUES))
    rows = db.execute(f"""select m.season_id, count(distinct m.id),
                                 count(distinct case when {USABLE} then m.id end)
                          from matches m left join player_match p on p.match_id = m.id
                          where m.competition_id in ({ph}) group by 1""", tuple(LEAGUES)).fetchall()
    return {sid: dict(fixtures=f, usable=u, partial=u < PARTIAL_SHARE * f) for sid, f, u in rows}


def load(db):
    q = lambda s, *a: pd.read_sql_query(s, db, params=a)
    comps = tuple(LEAGUES)
    ph = ",".join("?" * len(comps))
    seasons = q(f"select season_id, competition_id, year, status, finished from seasons where competition_id in ({ph}) and finished > 0", *comps)
    matches = q(f"select id match_id, season_id, competition_id, utc_date, home_team_id, away_team_id, home_team_name, away_team_name, score_home, score_away from matches where competition_id in ({ph})", *comps)
    pm = q(f"""select p.* from player_match p join matches m on m.id = p.match_id
               where m.competition_id in ({ph}) and {USABLE}""", *comps)
    poss = q(f"""select t.match_id, t.overview_ball_possession_all_home h, t.overview_ball_possession_all_away a
                 from team_match t join matches m on m.id = t.match_id where m.competition_id in ({ph})""", *comps)
    shots = q(f"""select s.match_id, s.player_id, s.x, s.y, s.expected_goals xg, s.result, s.is_goal, s.body_part, s.situation,
                  s.is_penalty, s.is_headed, s.minute from shots s join matches m on m.id = s.match_id where m.competition_id in ({ph})""", *comps)
    heat = q(f"select player_id, season_id, points from heatmaps where competition_id in ({ph})", *comps)
    people = q("select id player_id, name, date_of_birth, nationality, height_cm from players")
    squads = q("select id player_id, preferred_foot, market_value, contract_until, current_team_name from squads_now")
    return seasons, matches, pm, poss, shots, heat, people, squads


def aggregate(seasons, matches, pm, poss, shots, people):
    pm = pm.merge(matches[["match_id", "season_id", "competition_id", "home_team_id", "away_team_id", "utc_date"]], on="match_id")
    pm = pm[pm.position != "G"].copy()
    # Opponent possession share for each player's team in that match, to adjust defensive volumes.
    pos = matches[["match_id", "home_team_id"]].merge(poss, on="match_id", how="left")
    home_share = dict(zip(pos.match_id, pos.h))
    is_home = pm.team_id == pm.home_team_id
    own = pm.match_id.map(home_share)
    pm["opp_poss"] = np.where(is_home, 100 - own, own)
    # Penalty goals and non-penalty shots, from the shot list.
    shots = shots.copy()
    shots["dist"] = np.hypot(shots.x * PITCH_X / 100, (shots.y - 50) * PITCH_Y / 100)
    pen = shots.is_penalty.astype(bool)
    shots["pen_goal"] = (pen & shots.is_goal.astype(bool)).astype(int)
    shots["np"] = (~pen).astype(int)
    shots["np_dist"] = np.where(pen, 0.0, shots.dist)
    per = shots.groupby(["match_id", "player_id"]).agg(pen_goals=("pen_goal", "sum"), shots_np=("np", "sum"),
                                                        dist_sum=("np_dist", "sum"), headers=("is_headed", "sum")).reset_index()
    pm = pm.merge(per, on=["match_id", "player_id"], how="left")
    have_shots = set(shots.match_id)
    pm["shot_match"] = pm.match_id.isin(have_shots)
    pm["xg_match"] = pm.shooting_expected_goals.notna()
    pm["poss_w"] = np.where(pm.opp_poss.notna(), pm.minutes_played * 50 / pm.opp_poss.clip(25, 75), np.nan)

    g = pm.groupby(["player_id", "competition_id", "season_id"])
    agg = g.agg(
        min=("minutes_played", "sum"), apps=("match_id", "nunique"), starts=("started", "sum"),
        goals=("shooting_goals", "sum"), assists=("passing_assists", "sum"), shots_n=("shooting_total_shots", "sum"),
        on_target_n=("shooting_shots_on_target", "sum"), key_passes=("passing_key_passes", "sum"),
        big_chances=("shooting_big_chances_created", "sum"), crosses=("passing_total_crosses", "sum"),
        passes_n=("passing_total_passes", "sum"), passes_acc=("passing_accurate_passes", "sum"),
        long_n=("passing_total_long_balls", "sum"), long_acc=("passing_accurate_long_balls", "sum"),
        dribbles=("duels_won_contest", "sum"), touches=("general_touches", "sum"), dispossessed=("duels_dispossessed", "sum"),
        fouled=("general_was_fouled", "sum"), tackles_n=("defending_tackles", "sum"), interceptions_n=("defending_interceptions", "sum"),
        clearances_n=("defending_clearances", "sum"), dribbled_past=("duels_challenge_lost", "sum"), duel_w=("duels_duel_won", "sum"),
        duel_l=("duels_duel_lost", "sum"), aerials=("duels_aerial_won", "sum"), fouls=("general_fouls", "sum"),
        yellow=("general_yellow_cards", "sum"), red=("general_red_cards", "sum"),
        xg=("shooting_expected_goals", "sum"), xa=("shooting_expected_assists", "sum"), xg_matches=("xg_match", "sum"),
        rec=("defending_ball_recoveries", "sum"), rec_matches=("defending_ball_recoveries", "count"),
        rating=("rating", "mean"), pen_goals=("pen_goals", "sum"), shots_np=("shots_np", "sum"), dist_sum=("dist_sum", "sum"),
        shot_matches=("shot_match", "sum"), poss_w=("poss_w", "sum"), poss_min=("poss_w", "count"),
        position=("position", lambda s: s.mode().iat[0]), team=("team_id", lambda s: list(dict.fromkeys(s))),
        first=("utc_date", "min"),
    ).reset_index()
    # Defensive volumes per 90 minutes of an opponent with 50% of the ball (only matches with possession known).
    adj = agg.poss_w.where(agg.poss_min > 0)
    df = agg
    p90 = lambda c: df[c] / df["min"] * 90
    v = pd.DataFrame(index=df.index)
    v["shots"] = p90("shots_n")
    v["goals"] = p90("goals")
    v["on_target"] = np.where(df.shots_n >= 10, 100 * df.on_target_n / df.shots_n.where(df.shots_n > 0), np.nan)
    full_shots = df.shot_matches >= 0.9 * df.apps  # a distance from a partial shot list would mislead
    v["shot_dist"] = np.where((df.shots_np >= 10) & full_shots, df.dist_sum / df.shots_np.where(df.shots_np > 0), np.nan)
    v["key_passes"], v["assists"], v["big_chances"], v["crosses"] = p90("key_passes"), p90("assists"), p90("big_chances"), p90("crosses")
    v["passes"] = p90("passes_n")
    v["pass_pct"] = np.where(df.passes_n >= 100, 100 * df.passes_acc / df.passes_n.where(df.passes_n > 0), np.nan)
    v["long_balls"] = p90("long_n")
    v["long_pct"] = np.where(df.long_n >= 30, 100 * df.long_acc / df.long_n.where(df.long_n > 0), np.nan)
    v["dribbles"], v["touches"], v["dispossessed"], v["fouled"] = p90("dribbles"), p90("touches"), p90("dispossessed"), p90("fouled")
    for k in ("tackles", "interceptions", "clearances"):
        v[k] = df[f"{k}_n"] / adj * 90
    v["dribbled_past"] = p90("dribbled_past")
    duels = df.duel_w + df.duel_l
    v["duel_pct"] = np.where(duels >= 40, 100 * df.duel_w / duels.where(duels > 0), np.nan)
    v["aerials"], v["fouls"] = p90("aerials"), p90("fouls")
    # Extras, only where the provider covered (nearly) every match the player played.
    ok_xg = df.xg_matches >= 0.9 * df.apps
    v["xg"] = np.where(ok_xg, df.xg / df["min"] * 90, np.nan)
    v["xa"] = np.where(ok_xg, df.xa / df["min"] * 90, np.nan)
    v["recoveries"] = np.where(df.rec_matches >= 0.9 * df.apps, df.rec / df["min"] * 90, np.nan)
    v["rating"] = df.rating
    df = pd.concat([df, v.add_prefix("v_")], axis=1)
    df["xg_total"] = np.where(ok_xg, df.xg, np.nan)
    df["xa_total"] = np.where(ok_xg, df.xa, np.nan)
    df["pos"] = df.position.map({"D": "DEF", "M": "MID", "F": "FWD"})
    s = seasons.set_index("season_id")
    df["comp"] = df.competition_id.map(LEAGUES)
    df["season"] = df.season_id.map(s.year).map(label)
    df["start"] = df.season.str[:4].astype(int)
    df["complete"] = df.season_id.map(s.status) == "complete"
    people = people.set_index("player_id")
    df["name"] = df.player_id.map(people.name)
    df["nat"] = df.player_id.map(people.nationality)
    dob = pd.to_datetime(df.player_id.map(people.date_of_birth), errors="coerce")
    df["age"] = np.floor((pd.to_datetime(df.start.astype(str) + "-09-01") - dob).dt.days / 365.25)
    df["height"] = df.player_id.map(people.height_cm)
    return df


def scales(df):
    """Mean and spread of every stat among each league-season's regulars (900+ minutes)."""
    out = {}
    for key, part in df[df["min"] >= REF_MIN].groupby(["competition_id", "season_id"]):
        out[key] = {k: (part[f"v_{k}"].mean(), part[f"v_{k}"].std(ddof=0)) for k in KEYS}
    return out


def zscore(df, sc):
    """Standard scores within each league-season, clipped at ±3. Missing stays NaN."""
    Z = pd.DataFrame(index=df.index, columns=KEYS, dtype=float)
    for key, idx in df.groupby(["competition_id", "season_id"]).groups.items():
        if key not in sc:
            continue
        for k in KEYS:
            mu, sd = sc[key][k]
            Z.loc[idx, k] = ((df.loc[idx, f"v_{k}"] - mu) / sd).clip(-CLIP, CLIP) if sd else np.nan
    return Z


def percentiles(df, cols):
    """Within league-season, against its regulars: share beaten (ties half), 0-100."""
    P = pd.DataFrame(index=df.index, columns=cols, dtype=float)
    for _, idx in df.groupby(["competition_id", "season_id"]).groups.items():
        part = df.loc[idx]
        ref = part[part["min"] >= REF_MIN]
        for c in cols:
            r = np.sort(ref[f"v_{c}"].dropna().values)
            if not len(r):
                continue
            x = part[f"v_{c}"].values
            lo = np.searchsorted(r, x, "left")
            hi = np.searchsorted(r, x, "right")
            P.loc[idx, c] = np.where(np.isnan(x), np.nan, 100 * (lo + (hi - lo) / 2) / len(r))
    return P


def city(a, b, w=WEIGHTS):
    ok = ~(np.isnan(a) | np.isnan(b))
    return (w[ok] * np.abs(a[ok] - b[ok])).sum() / w[ok].sum() if ok.any() else np.inf


def rnd(x, dp):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), dp)


# ── Output ──────────────────────────────────────────────────────────────────

RESULT = {"goal": "g", "save": "s", "miss": "m", "block": "b", "post": "p", "blocked_off_line": "b"}
BODY = {"right_foot": "R", "left_foot": "L", "head": "H", "other": "O"}
SITU = {"assisted": "A", "regular": "O", "fast_break": "F", "corner": "C", "free_kick": "K", "set_piece": "S",
        "throw_in_set_piece": "T", "penalty": "P", "shootout": None}
GX, GY = 16, 10  # heatmap grid


def fold(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if unicodedata.category(c) != "Mn").lower().replace("ø", "o").replace("ß", "ss")


def keyed(df):
    df["skey"] = df.season.str.replace("/", "-") + "-" + df.comp.map(SHORT)
    df["rid"] = df.player_id.str[3:] + ":" + df.skey
    return df


def club_names(matches):
    a = matches[["home_team_id", "home_team_name"]].set_axis(["id", "name"], axis=1)
    b = matches[["away_team_id", "away_team_name"]].set_axis(["id", "name"], axis=1)
    return dict(pd.concat([a, b]).drop_duplicates("id").values)


def heat_grid(points):
    a = np.array(json.loads(points), dtype=float)
    if not len(a):
        return None
    g = np.zeros((GY, GX))
    xi = np.clip((a[:, 0] / 100 * GX).astype(int), 0, GX - 1)
    yi = np.clip(((100 - a[:, 1]) / 100 * GY).astype(int), 0, GY - 1)  # flipped: attacking left to right, right flank at the bottom
    np.add.at(g, (yi, xi), a[:, 2])
    return dict(n=int(a[:, 2].sum()), g=np.round(99 * g / g.max()).astype(int).flatten().tolist())


def write(name, obj):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False))
    return path.stat().st_size


def catalogue():
    out = []
    for x in METRICS:
        out.append({k: x[k] for k in ("key", "dim", "label", "short", "unit", "definition", "hi", "lo", "dp")})
    return out


def twin_test(pm_all, matches, poss, shots, people, seasons, sc, gap, pool_seasons):
    """Split each regular's season into odd and even matches. How often is a player's closest
    match their own other half? Run on a cross-league pool, scaled like the site."""
    pm = pm_all.merge(matches[["match_id", "season_id", "utc_date"]], on="match_id")
    pm = pm[pm.season_id.isin(pool_seasons)].sort_values("utc_date")
    pm["half"] = pm.groupby("player_id").cumcount() % 2
    halves = []
    for h in (0, 1):
        part = aggregate(seasons, matches, pm[pm.half == h].drop(columns=["season_id", "utc_date", "half"]), poss, shots, people)
        part["half"] = h
        halves.append(part)
    df = pd.concat(halves, ignore_index=True)
    df = df[df["min"] >= REF_MIN / 2]
    both = df.groupby(["player_id", "season_id"]).half.nunique()
    keep = both[both == 2].index
    df = df.set_index(["player_id", "season_id"]).loc[keep].reset_index()
    Z = zscore(df, sc).values.astype(float)
    a, b = np.flatnonzero(df.half == 0), np.flatnonzero(df.half == 1)
    key_b = {(df.player_id[i], df.season_id[i]): j for j, i in enumerate(b)}
    ranks, selfs = [], []
    base = (WEIGHTS * gap).sum()
    for i in a:
        d = np.array([city(Z[i], Z[j]) for j in b])
        own = key_b[(df.player_id[i], df.season_id[i])]
        ranks.append(int((d < d[own]).sum()) + 1)
        selfs.append(100 * (1 - d[own] / base))
    r = np.array(ranks)
    return dict(n=len(r), top1=round(float((r == 1).mean()), 3), top5=round(float((r <= 5).mean()), 3),
                median=int(np.median(r)), chance=round(1 / len(b), 4), self=int(round(float(np.median(selfs)))))


def name_group(z, taken, corr):
    """Two strongest, non-redundant traits. Being low on something is weaker evidence of a style."""
    tags = {x["key"]: x["tags"] for x in METRICS}
    score = {k: (v if v > 0 else -0.7 * v) for k, v in z.items()}
    picked = []
    for k in sorted(score, key=score.get, reverse=True):
        tag = tags[k][0 if z[k] > 0 else 1]
        if any(abs(corr.loc[k, j]) > 0.75 for j, _ in picked):
            continue
        picked.append((k, tag))
        if len(picked) >= 2 and (group_label(picked) not in taken or len(picked) == 3):
            break
    return group_label(picked[:3])


def group_label(picked):
    """"a and b", or "a, b and c"."""
    t = [x for _, x in picked]
    name = t[0] if len(t) == 1 else ", ".join(t[:-1]) + " and " + t[-1]
    return name[0].upper() + name[1:]


def cluster(part, ks, seeds=20):
    from sklearn.cluster import KMeans, kmeans_plusplus
    from sklearn.decomposition import PCA
    from sklearn.metrics import adjusted_rand_score, silhouette_samples
    # Work from exactly the rounded numbers the browser receives, so its replay of K-Means
    # lands on the same groups instead of drifting on near-ties.
    raw = part[[f"v_{k}" for k in KEYS]].set_axis(KEYS, axis=1).round(3)
    med = raw.median().fillna(0).round(5)  # a stat nobody in this league-season has: neutral for all
    filled = raw.fillna(med)
    mean, sd = filled.mean().round(5), filled.std(ddof=0).replace(0, 1).round(5)
    X = ((filled - mean) / sd).clip(-CLIP, CLIP).values * np.sqrt(WEIGHTS.round(6))  # as published in meta
    pca = PCA(2, svd_solver="full").fit(X)
    flip = np.array([1 if pca.components_[0][KEYS.index("shots")] > 0 else -1, 1 if pca.components_[1][KEYS.index("touches")] > 0 else -1])
    xy = pca.transform(X) * flip
    corr = filled.corr().fillna(0)
    sols = {}
    for k in ks:
        best = None
        for seed in range(seeds):
            _, idx = kmeans_plusplus(X, k, random_state=seed)
            km = KMeans(k, init=X[idx], n_init=1, max_iter=300, tol=0, algorithm="lloyd").fit(X)
            if best is None or km.inertia_ < best[0].inertia_ - 1e-9:
                best = (km, idx)
        km, idx = best
        order = np.argsort([part.v_shots.values[km.labels_ == c].mean() for c in range(k)])  # most defensive first
        remap = {int(o): n for n, o in enumerate(order)}
        lab = np.array([remap[int(x)] for x in km.labels_])
        cent = km.cluster_centers_[order]
        sil = silhouette_samples(X, lab)
        rng, aris = np.random.default_rng(7), []
        for b in range(10):
            sub = rng.choice(len(X), int(.8 * len(X)), replace=False)
            aris.append(adjusted_rand_score(lab[sub], KMeans(k, n_init=3, random_state=b).fit_predict(X[sub])))
        D = np.linalg.norm(X[:, None] - cent[None], axis=-1)
        groups, taken = [], []
        for c in range(k):
            z = dict(zip(KEYS, cent[c] / np.sqrt(WEIGHTS.round(6))))
            nm = name_group(z, taken, corr)
            taken.append(nm)
            members = np.flatnonzero(lab == c)
            groups.append(dict(name=nm, size=len(members), z=[round(float(v), 3) for v in z.values()],
                               reps=[part.rid.iat[i] for i in members[np.argsort(D[members, c])][:5]]))
        sols[str(k)] = dict(init=[int(i) for i in idx[order]], labels=lab.tolist(), groups=groups,
                            silhouette=round(float(sil.mean()), 3), stability=round(float(np.mean(aris)), 3))
    return dict(ids=part.rid.tolist(), v=[[rnd(x, 3) for x in row] for row in raw.values],
                mean=mean.round(5).tolist(), sd=sd.round(5).tolist(), median=med.round(5).tolist(),
                xy=[[round(float(a), 3), round(float(b), 3)] for a, b in xy],
                pca=dict(variance=[round(float(v), 3) for v in pca.explained_variance_ratio_],
                         loadings=[(pca.components_[a] * flip[a]).round(4).tolist() for a in (0, 1)],
                         center=pca.mean_.round(5).tolist()),
                solutions=sols)


FAMOUS = ["Bukayo Saka", "Rodri", "Mohamed Salah", "Erling Haaland", "Lamine Yamal", "Pedri", "Jude Bellingham", "Harry Kane",
          "Jamal Musiala", "Florian Wirtz", "Virgil van Dijk", "Kylian Mbappé", "Martin Ødegaard", "Cole Palmer", "Declan Rice",
          "Vinícius Júnior", "Kevin De Bruyne", "Bruno Fernandes", "Alexander Isak", "Michael Olise"]


def fame_map():
    """Triviverse's own recognisability scores, by folded name."""
    path = ROOT / "src/data/canonical/players.recognisable.generated.json"
    out = {}
    for p in json.loads(path.read_text()):
        out[fold(p["displayName"])] = max(out.get(fold(p["displayName"]), 0), p.get("fame") or 0) + 1
    return out


def main(only_home=False):
    db = sqlite3.connect(DB)
    seasons, matches, pm, poss, shots, heat, people, squads = load(db)
    clubs = club_names(matches)
    # Partial league-seasons (Premier League 2014/15: player stats for 80 of 380 matches) would
    # give every player a fraction of a season and skew the league's averages, so they take no
    # part in player stats at all. Their team data, which is complete, lives in Team Lab.
    cov = season_coverage(db)
    partial = {sid for sid, c in cov.items() if c["partial"]}
    pm = pm[~pm.match_id.isin(matches[matches.season_id.isin(partial)].match_id)]
    df = keyed(aggregate(seasons, matches, pm, poss, shots, people))
    df = df[df["min"] >= 270].reset_index(drop=True)
    sc = scales(df)
    Z = zscore(df, sc)
    df["club"] = df.team.map(lambda ts: " / ".join(clubs.get(t, t) for t in ts))
    P = percentiles(df, KEYS + [x["key"] for x in EXTRAS])
    zv = Z.values.astype(float)

    ref = np.flatnonzero(df["min"].values >= REF_MIN)
    rng = np.random.default_rng(1)
    i, j = rng.choice(ref, 40000), rng.choice(ref, 40000)
    gap = np.nanmean(np.abs(zv[i] - zv[j]), axis=0)  # average gap between two random regulars, per stat
    base_of = lambda a, b: (WEIGHTS * gap)[~(np.isnan(a) | np.isnan(b))].sum() / WEIGHTS[~(np.isnan(a) | np.isnan(b))].sum()
    score = lambda a, b: 100 * (1 - city(a, b) / base_of(a, b))

    show = np.flatnonzero(df["min"].values >= SHOW_MIN)
    if only_home:
        meta = json.loads((OUT / "index.json").read_text())["meta"]
        return home(df, zv, show, score, meta, db, P)
    print(f"{len(df):,} player-seasons; {len(show):,} with {SHOW_MIN}+ minutes; {len(ref):,} regulars")

    # ── index.json
    seasons_meta = []
    for (cid, sid), part in df.iloc[show].groupby(["competition_id", "season_id"]):
        row = part.iloc[0]
        seasons_meta.append(dict(key=row.skey, comp=row.comp, season=row.season, start=int(row.start), complete=bool(row.complete),
                                 players=len(part), regulars=int((part["min"] >= REF_MIN).sum()),
                                 xg=bool(part.v_xg.notna().mean() > 0.5), heat=False))
    rows = []
    for k in show:
        r = df.iloc[k]
        rows.append([r.rid, r["name"], r.club, SHORT[r.comp], r.season, r.pos, None if math.isnan(r.age) else int(r.age), int(r["min"]),
                     int(r.apps), int(r.goals), int(r.assists), [None if math.isnan(z) else int(round(z * QZ)) for z in zv[k]]])

    # ── shards: everything about a player, every season (270+ minutes)
    sq = squads.drop_duplicates("player_id").set_index("player_id")
    ppl = people.set_index("player_id")
    hm = {(h.player_id, h.season_id): h.points for h in heat.itertuples()}
    heat_keys = set()
    shots = shots.merge(matches[["match_id", "season_id"]], on="match_id")
    shot_groups = {k: g for k, g in shots.groupby(["player_id", "season_id"])}
    xkeys = [x["key"] for x in EXTRAS]
    shards = [dict() for _ in range(NSHARD)]
    for pid, part in df.groupby("player_id"):
        bio = ppl.loc[pid]
        entry = dict(id=pid[3:], name=bio["name"], nat=bio.nationality, dob=bio.date_of_birth, height=None if pd.isna(bio.height_cm) else int(bio.height_cm))
        if pid in sq.index:
            s_ = sq.loc[pid]
            entry.update(foot=s_.preferred_foot, value=None if pd.isna(s_.market_value) else int(s_.market_value),
                         contract=s_.contract_until, now=s_.current_team_name)
        out = []
        for k in part.sort_values(["start", "first"]).index:
            r = df.loc[k]
            item = dict(key=r.skey, comp=r.comp, season=r.season, club=r.club, pos=r.pos, age=None if math.isnan(r.age) else int(r.age),
                        min=int(r["min"]), apps=int(r.apps), starts=int(r.starts), goals=int(r.goals), assists=int(r.assists),
                        pens=int(r.pen_goals), yellow=int(r.yellow), red=int(r.red), xg=rnd(r.xg_total, 2), xa=rnd(r.xa_total, 2),
                        v=[rnd(r[f"v_{m_}"], 3) for m_ in KEYS], x=[rnd(r[f"v_{m_}"], 3) for m_ in xkeys],
                        pct=[rnd(P.at[k, m_], 0) for m_ in KEYS], xpct=[rnd(P.at[k, m_], 0) for m_ in xkeys],
                        z=[None if math.isnan(z) else int(round(z * QZ)) for z in zv[k]])
            g = shot_groups.get((pid, r.season_id))
            if g is not None:
                item["shots"] = [[round(float(s.x), 1), round(float(s.y), 1), rnd(s.xg, 3), RESULT.get(s.result, "m"), BODY.get(s.body_part, "O"),
                                  SITU.get(s.situation, "O"), int(s.minute)] for s in g.itertuples() if s.situation != "shootout"]
                item["shotsFull"] = bool(r.shot_matches >= 0.9 * r.apps)
            if (pid, r.season_id) in hm:
                item["heat"] = heat_grid(hm[(pid, r.season_id)])
                heat_keys.add(r.skey)
            out.append(item)
        entry["seasons"] = out
        shards[shard_of(entry["id"])][entry["id"]] = entry
    for s_ in seasons_meta:
        s_["heat"] = s_["key"] in heat_keys
    total = sum(write(f"players/{n:03d}.json", sh) for n, sh in enumerate(shards))
    print(f"shards: {total / 1e6:.1f} MB")

    # ── validation
    twin = twin_test(pm, matches, poss, shots.drop(columns=["season_id"]), people, seasons, sc, gap,
                     set(seasons[seasons.year == "24/25"].season_id))
    print("twin test", twin)

    # ── player types, one league-season at a time (regulars only)
    pops = [("ALL", "All outfield players", range(3, 9)), ("DEF", "Defenders", range(2, 6)),
            ("MID", "Midfielders", range(2, 6)), ("FWD", "Forwards", range(2, 5))]
    for (cid, sid), part in df[df["min"] >= REF_MIN].groupby(["competition_id", "season_id"]):
        out = {}
        for key, lab_, ks in pops:
            sub = part if key == "ALL" else part[part.pos == key]
            if len(sub) >= 40:
                out[key] = dict(label=lab_, **cluster(sub.reset_index(drop=True), ks))
        write(f"arch/{part.skey.iat[0]}.json", dict(key=part.skey.iat[0], populations=out))
    print("archetypes written")

    meta = dict(metrics=catalogue(), extras=[{k: x[k] for k in ("key", "dim", "label", "short", "unit", "definition", "dp")} for x in EXTRAS],
                dimensions=[dict(key=k, label=l_, blurb=b) for k, l_, b in DIMENSIONS], invert=[x["key"] for x in METRICS if x["invert"]],
                weights=WEIGHTS.round(6).tolist(), gap=[round(float(g_), 4) for g_ in gap], qz=QZ, clip=CLIP,
                refMinutes=REF_MIN, showMinutes=SHOW_MIN, seasons=sorted(seasons_meta, key=lambda s_: (-s_["start"], s_["comp"])),
                leagues={v: k for k, v in SHORT.items()}, twin=twin,
                columns=["id", "name", "club", "league", "season", "pos", "age", "min", "apps", "goals", "assists", "z"])
    print(f"index: {write('index.json', dict(meta=meta, rows=rows)) / 1e6:.2f} MB")
    home(df, zv, show, score, meta, db, P)
    fixtures(df, zv, show, gap)


def partial_seasons(db, seasons):
    cov = season_coverage(db)
    s = seasons.set_index("season_id")
    return [dict(comp=LEAGUES[s.competition_id[sid]], season=label(s.year[sid]), fixtures=c["fixtures"], usable=c["usable"])
            for sid, c in sorted(cov.items()) if c["partial"] and sid in s.index]


def spread(items, quota):
    """Best scores first, a fixed number per position, nobody twice. Defenders' seasons are the
    most alike, so without a quota they would fill every slot."""
    seen, out, used = set(), [], Counter()
    for e in sorted(items, key=lambda e: -e["score"]):
        pos = e["a"]["pos"]
        if used[pos] < quota.get(pos, 0) and not {e["a"]["name"], e["b"]["name"]} & seen:
            seen |= {e["a"]["name"], e["b"]["name"]}
            used[pos] += 1
            out.append(e)
    return out


def home(df, zv, show, score, meta, db, P):
    """The landing page: real findings from the data, and the hero's worked examples."""
    fame = fame_map()
    df["fame"] = df["name"].map(lambda n: fame.get(fold(n), 0))
    S = df.iloc[show]
    reg = S[S["min"] >= 1800]
    card = lambda k: dict(id=df.rid[k], name=df["name"][k], club=df.club[k], league=SHORT[df.comp[k]], season=df.season[k],
                          pos=df.pos[k], age=None if math.isnan(df.age[k]) else int(df.age[k]), min=int(df["min"][k]),
                          z=[None if math.isnan(z) else int(round(z * QZ)) for z in zv[k]])

    def nearest(k, pool, n=1):
        d = sorted(((score(zv[k], zv[j]), j) for j in pool if df.player_id[j] != df.player_id[k]), reverse=True)
        return d[:n]

    # Echoes: today's stars, and the past season closest to theirs.
    latest = reg[(reg.start == 2025) & (reg.fame >= 50)].sort_values("fame", ascending=False)
    past = reg[(reg.start <= 2018) & (reg.fame >= 40)].index.values
    echoes = []
    for k in latest.index:
        (s, j), = nearest(k, past)
        echoes.append(dict(a=card(k), b=card(j), score=round(s)))
    echoes = spread(echoes, {"FWD": 3, "MID": 3, "DEF": 2})

    # Young players and the stars they resemble at the same age.
    young = reg[(reg.start == 2025) & (reg.age <= 21) & (reg.fame >= 30)].index.values
    stars = S[(S.fame >= 50) & (S["min"] >= 1500) & (S.start <= 2021)]
    young_out = []
    for k in young:
        pool = stars[stars.age == df.age[k]].index.values
        if len(pool):
            (s, j), = nearest(k, pool)
            young_out.append(dict(a=card(k), b=card(j), score=round(s)))
    young_out = spread(young_out, {"FWD": 3, "MID": 3, "DEF": 2})

    # One of a kind: the seasons least like anyone else's (every other regular season, any league).
    pool = reg.index.values
    unique = []
    for k in reg[reg.fame >= 50].index:
        (s, j), = nearest(k, pool)
        unique.append((s, k, j))
    unique = [dict(a=card(k), b=card(j), score=round(s)) for s, k, j in sorted(unique)[:6]]

    # Reinventions: the biggest change between two consecutive seasons of the same player.
    rein = []
    for pid, part in reg.sort_values("start").groupby("player_id"):
        ks = part.index.values
        for a, b in zip(ks, ks[1:]):
            if df.start[b] == df.start[a] + 1 and df.fame[a] >= 50:
                rein.append((score(zv[a], zv[b]), a, b))
    keys = [x["key"] for x in meta["metrics"]]
    def shift(a, b):
        d = [(zv[b][i] - zv[a][i], i) for i in range(len(keys)) if not (math.isnan(zv[a][i]) or math.isnan(zv[b][i]))]
        return [dict(key=keys[i], z=round(float(v), 2)) for v, i in sorted(d, key=lambda t: -abs(t[0]))[:3]]
    rein = [dict(a=card(a), b=card(b), score=round(s), shift=shift(a, b)) for s, a, b in sorted(rein)[:6]]

    # Records: the highest per-90 seasons in 13 years (1,800+ minutes).
    rec = []
    for key in ("dribbles", "key_passes", "tackles", "aerials", "interceptions", "shots"):
        k = reg[f"v_{key}"].idxmax()
        rec.append(dict(key=key, value=round(float(df[f"v_{key}"][k]), 2), **card(k)))
    xgd = reg[reg.xg_total.notna()].assign(d=lambda t: t.goals - t.pen_goals - t.xg_total + 0 * t.goals)
    over = xgd.sort_values("d", ascending=False).head(1).index[0]
    rec.append(dict(key="beat_xg", value=round(float(df.goals[over] - df.xg_total[over]), 1), goals=int(df.goals[over]), xg=round(float(df.xg_total[over]), 1), **card(over)))

    # Hero: a few stars, their eight closest seasons anywhere.
    hero = []
    for name in FAMOUS:
        cand = reg[(reg["name"] == name) & reg.complete].sort_values("start")
        if not len(cand):
            continue
        k = cand.index[-1]
        hero.append(dict(subject=card(k), matches=[dict(**card(j), score=round(s)) for s, j in nearest(k, reg.index.values, 8)]))

    # Coverage, for the credibility strip.
    one = lambda sql: db.execute(sql).fetchone()[0]
    big5 = "('" + "','".join(LEAGUES) + "')"
    # Usable matches and appearances (stats present), not fixtures or squad listings.
    seasons = pd.read_sql_query(f"select season_id, competition_id, year from seasons where competition_id in {big5}", db)
    part = partial_seasons(db, seasons)
    cov = dict(fixtures=one(f"select count(*) from matches where competition_id in {big5}"),
               matches=one(f"select count(distinct p.match_id) from player_match p join matches m on m.id=p.match_id where m.competition_id in {big5} and {USABLE}"),
               performances=one(f"select count(*) from player_match p join matches m on m.id=p.match_id where m.competition_id in {big5} and {USABLE}"),
               shots=one(f"select count(*) from shots s join matches m on m.id=s.match_id where m.competition_id in {big5} and s.situation != 'shootout'"),
               heatmaps=one(f"select count(*) from heatmaps where competition_id in {big5}"),
               players=int(df.player_id.nunique()), seasons=len(meta["seasons"]), regulars=int(len(reg)), partial=part,
               leagues=[dict(name=v, short=SHORT[v], first=min(s_["season"] for s_ in meta["seasons"] if s_["comp"] == v),
                             xg=min((s_["season"] for s_ in meta["seasons"] if s_["comp"] == v and s_["xg"]), default=None),
                             heat=sorted(s_["season"] for s_ in meta["seasons"] if s_["comp"] == v and s_["heat"]),
                             partial=[p_["season"] for p_ in part if p_["comp"] == v])
                        for v in LEAGUES.values()])
    lite = dict(dimensions=meta["dimensions"], qz=QZ, metrics=[dict(key=x["key"], dim=x["dim"], label=x["label"], invert=x["key"] in meta["invert"]) for x in meta["metrics"]],
                twin=meta["twin"])
    size = write("home.json", dict(meta=lite, echoes=echoes, young=young_out, unique=unique, reinventions=rein, records=rec, hero=hero, coverage=cov))
    print(f"home: {size / 1e3:.0f} KB; echoes {len(echoes)}, young {len(young_out)}, hero {len(hero)}")


def fixtures(df, zv, show, gap):
    """Plain numpy answers for test/scoutlab.test.js to check the browser engine against."""
    out = []
    rows = list(show)
    for name in ("Rodri", "Mohamed Salah", "Virgil van Dijk"):
        k = [r for r in rows if df["name"][r] == name][-1]
        zq = np.round(zv[k] * QZ) / QZ
        zz = np.round(zv[rows] * QZ) / QZ
        d = np.array([city(zq, zz[t]) if rows[t] != k else np.inf for t in range(len(rows))])
        top = np.argsort(d, kind="stable")[:10]
        out.append(dict(query=df.rid[k], ids=[df.rid[rows[t]] for t in top], dist=[round(float(d[t]), 6) for t in top]))
    (ROOT / "test/fixtures/scoutlab-neighbours.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main(only_home="--home" in sys.argv)

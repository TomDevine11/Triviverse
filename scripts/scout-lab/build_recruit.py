"""Recruitment Lab: the unified player-season dataset, roles, market model and squad audits.

Reads what build_lab.py and build_teams.py published (index.json, teams/index.json), the private
TheStatsAPI archive (squads, heatmaps, minutes by team), the identity crosswalk (crosswalk.py) and
the Transfermarkt caches. Writes src/scoutlab/data/recruit/:

  index.json        one row per player-season in index.json (same order): roles, role fits,
                    performance in role, team; plus a table of players (age now, estimated market
                    value, contract, current club, Transfermarkt identity) and the market model
  tm/NN.json        64 shards: Transfermarkt transfers (actual fees, kept apart from the market
                    value at the time) and league career, by player
  squads/<tid>.json one per current top-five club: the squad audit
  test/fixtures/scoutlab-recruit.json   answers the browser must reproduce

Deterministic: no randomness except seeded pair sampling, fixed seeds, sorted iteration.
Missing stays missing: a role fit, a performance score or a value is null when its inputs are.
"""
import glob
import json
import math
import re
import sqlite3
import sys
import zlib
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from build_lab import DB, LEAGUES, OUT, QZ, SHORT, label  # noqa: E402
from crosswalk import TM, TM_LEAGUE  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VALUE_DATE = "2026-12-18"  # the day the current squads, market values and contracts were downloaded
CURRENT_START = 2026
REG = 900  # minutes: a regular, for reference groups
NSHARD = 64
ZB = 60  # quantised z runs from -60 to 60 (clip 3 x QZ 20)

# ── Roles ────────────────────────────────────────────────────────────────────
# Each role is a direction in the player's stats, measured against his own position group in his
# own league-season: the average of the listed standard scores, signed. Heatmap width (how far
# from the middle of the pitch his touches are) and height (how far forward) join where a heatmap
# exists; a third item limits a component to one position group. Key metrics are what doing the role well looks like, used for performance in the role.
R = lambda key, label, short, family, groups, comp, keym, blurb: dict(
    key=key, label=label, short=short, family=family, groups=groups, comp=comp, key_metrics=keym, blurb=blurb)
ROLES = [
    R("cb_stop", "Stopper centre-back", "Stopper", "cb", ["DEF"],
      [("clearances", 1), ("aerials", 1), ("duel_pct", 1), ("crosses", -1), ("dribbles", -1), ("width", -1)],
      ["duel_pct", "aerials", "clearances", "interceptions", "dribbled_past"],
      "Defends the box: clears, heads and contests, and rarely carries or crosses."),
    R("cb_ball", "Ball-playing centre-back", "Ball-playing CB", "cb", ["DEF"],
      [("passes", 1), ("long_balls", 1), ("long_pct", 1), ("pass_pct", 1), ("crosses", -1), ("width", -1)],
      ["pass_pct", "long_pct", "passes", "duel_pct", "interceptions"],
      "A central defender who builds play: many passes, long and accurate."),
    R("fb_def", "Defensive full-back", "Defensive FB", "fb", ["DEF"],
      [("width", 1), ("tackles", 1), ("interceptions", 1), ("key_passes", -1), ("clearances", -1)],
      ["tackles", "interceptions", "duel_pct", "dribbled_past", "pass_pct"],
      "Plays wide and defends first: tackles and interceptions, little final ball."),
    R("fb_att", "Attacking full-back", "Attacking FB", "fb", ["DEF"],
      [("width", 1), ("crosses", 1), ("key_passes", 1), ("dribbles", 1), ("touches", 1), ("clearances", -1)],
      ["key_passes", "crosses", "assists", "dribbles", "big_chances"],
      "Plays wide and joins attacks: crosses, carries and chances made."),
    R("dm_win", "Ball-winning midfielder", "Ball-winner", "cm", ["MID"],
      [("tackles", 1), ("interceptions", 1), ("fouls", 1), ("shots", -1), ("key_passes", -1)],
      ["tackles", "interceptions", "duel_pct", "pass_pct", "dribbled_past"],
      "Wins the ball back: tackles, interceptions and fouls, and leaves the attacking to others."),
    R("dm_play", "Deep-lying playmaker", "Deep playmaker", "cm", ["MID"],
      [("passes", 1), ("long_balls", 1), ("pass_pct", 1), ("touches", 1), ("shots", -1), ("height", -1)],
      ["passes", "pass_pct", "long_pct", "key_passes", "interceptions"],
      "Sets the rhythm from deep: lots of the ball and lots of passes, long and short."),
    R("b2b", "Box-to-box midfielder", "Box-to-box", "cm", ["MID"],
      [("tackles", 1), ("shots", 1), ("dribbles", 1), ("fouled", 1), ("long_balls", -1)],
      ["tackles", "key_passes", "shots", "dribbles", "duel_pct"],
      "Does some of everything: wins the ball, carries it and gets shots away."),
    R("am", "Attacking midfielder", "Attacking mid", "am", ["MID"],
      [("key_passes", 1), ("big_chances", 1), ("shots", 1), ("dribbles", 1), ("tackles", -1), ("width", -1), ("height", 1)],
      ["key_passes", "big_chances", "assists", "goals", "dribbles"],
      "Plays between the lines: creates and shoots from central areas."),
    R("winger", "Winger", "Winger", "wide", ["MID", "FWD"],
      [("width", 1), ("crosses", 1), ("dribbles", 1), ("key_passes", 1), ("aerials", -1), ("passes", -1, "MID")],
      ["dribbles", "key_passes", "big_chances", "assists", "crosses"],
      "Stays wide to beat a man and deliver: dribbles, crosses and chances made, with fewer passes than a central player. Corner-takers' crosses count too, a known blur."),
    R("inside", "Inside forward", "Inside forward", "wide", ["FWD"],
      [("shots", 1), ("dribbles", 1), ("goals", 1), ("width", 1), ("crosses", -1), ("aerials", -1)],
      ["goals", "shots", "dribbles", "key_passes", "on_target"],
      "Starts wide and cuts in to shoot: goals and dribbles rather than crosses."),
    R("target", "Target forward", "Target forward", "cf", ["FWD"],
      [("aerials", 1), ("duel_pct", 1), ("fouled", 1), ("dribbles", -1), ("width", -1)],
      ["goals", "aerials", "duel_pct", "fouled", "key_passes"],
      "A focal point: wins headers and duels and draws fouls with his back to goal."),
    R("poacher", "Penalty-box striker", "Box striker", "cf", ["FWD"],
      [("goals", 1), ("shots", 1), ("shot_dist", -1), ("touches", -1), ("passes", -1), ("width", -1)],
      ["goals", "shots", "on_target", "shot_dist", "big_chances"],
      "Lives in the box: few touches, close-range shots and goals."),
    R("creator", "Creative forward", "Creative forward", "cf", ["FWD"],
      [("key_passes", 1), ("passes", 1), ("touches", 1), ("assists", 1), ("aerials", -1), ("width", -1)],
      ["key_passes", "assists", "goals", "passes", "big_chances"],
      "A forward who drops in and links play: touches, passes and chances made."),
]
RKEYS = [r["key"] for r in ROLES]
GROUPS = {g: [i for i, r in enumerate(ROLES) if g in r["groups"]] for g in ("DEF", "MID", "FWD")}
FAMILIES = [("cb", "Centre-backs"), ("fb", "Full-backs"), ("cm", "Central midfield"), ("am", "Attacking midfield"),
            ("wide", "Wide attackers"), ("cf", "Centre-forwards")]
CONF = ["clear", "likely", "mixed", "weak"]
WIDTH_ROLES = {"fb_def", "fb_att", "winger", "inside"}  # roles that can't be told apart without a heatmap


def write(name, obj):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean(obj), separators=(",", ":"), ensure_ascii=False, allow_nan=False))
    return path.stat().st_size


def clean(o):
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    return o


def years(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days / 365.25


# ── Shared scoring (the browser reimplements these exactly; test/scoutlab-recruit.test.js checks) ──

def pct_good(hist, zq, invert):
    """Share of the role's peers this value beats, in the good direction (ties count half), 0-100."""
    if zq is None or hist is None:
        return None
    n = sum(hist)
    if not n:
        return None
    i = max(-ZB, min(ZB, zq)) + ZB
    less, eq = sum(hist[:i]), hist[i]
    more = n - less - eq
    return 100 * ((more if invert else less) + eq / 2) / n


def perf_in(role, zrow, hist, metrics, invert):
    """Performance in a role: mean percentile among the role's regulars over its key metrics (3+ needed)."""
    vals = []
    for m in role["key_metrics"]:
        k = metrics.index(m)
        inv = invert[k] if m != "shot_dist" else True  # closer shots are better for a striker
        p = pct_good(hist[role["key"]][m], zrow[k], inv)
        if p is not None:
            vals.append(p)
    return sum(vals) / len(vals) if len(vals) >= 3 else None


def city(a, b, w):
    s = tw = 0.0
    for x, y, wi in zip(a, b, w):
        if x is None or y is None:
            continue
        s += wi * abs(x - y)
        tw += wi
    return s / tw if tw else None


def sim100(a, b, w, gap):
    """100 = identical, 0 = no closer than a random pair; clipped to 0-100 for use as a component."""
    d = city(a, b, w)
    if d is None:
        return None
    base = city([0 if x is not None and y is not None else None for x, y in zip(a, b)], gap, w)
    return max(0.0, min(100.0, 100 * (1 - d / base))) if base else None


# ── Build ────────────────────────────────────────────────────────────────────

def load():
    idx = json.loads((OUT / "index.json").read_text())
    teams = json.loads((OUT / "teams/index.json").read_text())
    cw = json.loads((ROOT / "data/scout-lab/crosswalk.json").read_text())
    return idx, teams, cw


def main_teams(db):
    """Team with the most league minutes, for each player-season (index id)."""
    ph = ",".join("?" * len(LEAGUES))
    rows = db.execute(f"""select p.player_id, s.year, m.competition_id, p.team_id, sum(p.minutes_played) mins
                          from player_match p join matches m on m.id = p.match_id join seasons s on s.season_id = m.season_id
                          where m.competition_id in ({ph}) and p.minutes_played > 0 group by 1, 2, 3, 4""", tuple(LEAGUES)).fetchall()
    best = {}
    for pid, year, comp, team, mins in sorted(rows):
        rid = f"{pid[3:]}:{label(year).replace('/', '-')}-{SHORT[LEAGUES[comp]]}"
        if rid not in best or mins > best[rid][1]:
            best[rid] = (team[3:], mins)
    return {k: v[0] for k, v in best.items()}


def heat_features(db):
    """Width (mean distance from the centre line, 0-50) and height (mean x, 0-100) of a player's touches."""
    seasons = dict(db.execute("select season_id, year from seasons").fetchall())
    out = {}
    for pid, sid, comp, pts in db.execute("select player_id, season_id, competition_id, points from heatmaps"):
        if comp not in LEAGUES or sid not in seasons:
            continue
        a = np.array(json.loads(pts), dtype=float)
        if not len(a) or a[:, 2].sum() <= 0:
            continue
        w = a[:, 2] / a[:, 2].sum()
        rid = f"{pid[3:]}:{label(seasons[sid]).replace('/', '-')}-{SHORT[LEAGUES[comp]]}"
        out[rid] = (float((np.abs(a[:, 1] - 50) * w).sum()), float((a[:, 0] * w).sum()))
    return out


def group_scores(rows, metrics, heat):
    """Standard scores within each (league-season, position group), against its regulars; width/height too."""
    keys = metrics + ["width", "height"]
    by = defaultdict(list)
    for i, r in enumerate(rows):
        if r["pos"]:
            by[(r["skey"], r["pos"])].append(i)
    G = [dict() for _ in rows]
    for (_, _), members in sorted(by.items()):
        regs = [i for i in members if rows[i]["min"] >= REG]
        for k, key in enumerate(keys):
            val = (lambda i: rows[i]["z"][k] / QZ if rows[i]["z"][k] is not None else None) if key in metrics else \
                  (lambda i, j=0 if key == "width" else 1: heat[rows[i]["id"]][j] if rows[i]["id"] in heat else None)
            ref = [val(i) for i in regs if val(i) is not None]
            if len(ref) < 15:
                continue
            mu, sd = float(np.mean(ref)), float(np.std(ref))
            if sd == 0:
                continue
            for i in members:
                v = val(i)
                if v is not None:
                    G[i][key] = max(-3.0, min(3.0, (v - mu) / sd))
    return G


def classify(G, rows):
    fits, prim, sec, conf = [], [], [], []
    for i, r in enumerate(rows):
        f = [None] * len(ROLES)
        for ri in GROUPS.get(r["pos"], []):
            comp = [c for c in ROLES[ri]["comp"] if len(c) < 3 or c[2] == r["pos"]]  # a third item limits a component to one group
            have = [c[1] * G[i][c[0]] for c in comp if c[0] in G[i]]
            if len(have) >= 0.6 * len(comp):
                f[ri] = sum(have) / len(have)
        fits.append(f)
        ranked = sorted([(v, ri) for ri, v in enumerate(f) if v is not None], key=lambda t: (-t[0], t[1]))
        if not ranked:
            prim.append(None); sec.append(None); conf.append(None)
            continue
        (v1, r1) = ranked[0]
        v2, r2 = ranked[1] if len(ranked) > 1 else (-9, None)
        margin = v1 - v2
        c = 0 if margin >= 0.5 else 1 if margin >= 0.25 else 2
        if r["min"] < REG or (ROLES[r1]["key"] in WIDTH_ROLES and "width" not in G[i]):
            c = min(c + 1, 2)
        if v1 < 0.2:
            c = 3
        prim.append(r1)
        sec.append(r2 if r2 is not None and v2 > 0 and v2 >= v1 - 0.4 else None)
        conf.append(c)
    return fits, prim, sec, conf


def histograms(rows, prim, metrics):
    hist = {}
    for ri, role in enumerate(ROLES):
        peers = [r for r, p in zip(rows, prim) if p == ri and r["min"] >= REG]
        h = {}
        for k, m in enumerate(metrics):
            c = [0] * (2 * ZB + 1)
            for r in peers:
                if r["z"][k] is not None:
                    c[max(-ZB, min(ZB, r["z"][k])) + ZB] += 1
            h[m] = c
        hist[role["key"]] = h
    return hist


def fit_base(fits, rows):
    """Average gap between two random regulars' role fits, per role (the yardstick for role similarity)."""
    rng = np.random.default_rng(3)
    out = {}
    for g, ris in GROUPS.items():
        regs = [i for i, r in enumerate(rows) if r["pos"] == g and r["min"] >= REG]
        a, b = rng.choice(regs, 20000), rng.choice(regs, 20000)
        for ri in ris:
            d = [abs(fits[i][ri] - fits[j][ri]) for i, j in zip(a, b) if fits[i][ri] is not None and fits[j][ri] is not None]
            out.setdefault(RKEYS[ri], []).append(float(np.mean(d)))
    return {k: round(float(np.mean(v)), 4) for k, v in out.items()}


# ── Transfermarkt ────────────────────────────────────────────────────────────

FEE = re.compile(r"€([\d.,]+)(m|k|bn)?")


def money(s):
    m = FEE.search(s or "")
    if not m:
        return None
    v = float(m[1].replace(",", ""))
    return int(round(v * {"m": 1e6, "k": 1e3, "bn": 1e9, None: 1}[m[2]]))


def fee_of(s):
    """(type, euros): paid fee, loan fee, free, loan, end of loan, unknown. Never a market value."""
    s = s or ""
    if s.startswith("Loan fee"):
        return "loanfee", money(s)
    if s.startswith("End of loan"):
        return "loanend", None
    if s == "free transfer":
        return "free", 0
    if s == "loan transfer":
        return "loan", None
    if s in ("?", ""):
        return "unknown", None
    if s in ("-", "draft"):
        return "none", None
    v = money(s)
    return ("paid", v) if v is not None else ("unknown", None)


def tm_data(tm_ids):
    names = {}
    for f in glob.glob(str(TM / "clubnames.*.json")):
        names.update(json.loads(Path(f).read_text()))
    lg_of = {v: k for k, v in {"PL": "GB1", "LL": "ES1", "SA": "IT1", "BL": "L1", "L1": "FR1"}.items()}
    career = defaultdict(list)
    for lg in list(TM_LEAGUE.values()) + ["CL"]:
        for f in sorted(glob.glob(str(TM / "cache" / lg / "*.json"))):
            season, club = Path(f).stem.split("-", 1)
            d = json.loads(Path(f).read_text())
            for p in d["players"]:
                if p["id"] in tm_ids:
                    career[p["id"]].append([int(season), lg_of.get(lg, "UCL"), club, names.get(club, d.get("slug", "").replace("-", " ").title()),
                                            p.get("apps"), p.get("goals")])
    transfers = {}
    club_re = re.compile(r"/verein/(\d+)")
    for t in sorted(tm_ids):
        f = TM / "cache/transfers" / f"{t}.json"
        if not f.exists():
            continue
        try:
            d = json.loads(f.read_text())
        except ValueError:
            continue
        out = []
        for x in d.get("transfers", []):
            if x.get("upcoming") or x.get("futureTransfer"):
                continue
            kind, fee = fee_of(x.get("fee"))
            fr, to = x.get("from") or {}, x.get("to") or {}
            mf, mt = club_re.search(fr.get("href") or ""), club_re.search(to.get("href") or "")
            out.append([x.get("dateUnformatted"), mf[1] if mf else None, fr.get("clubName"), mt[1] if mt else None, to.get("clubName"),
                        kind, fee, money(x.get("marketValue"))])
        out.sort(key=lambda r: r[0] or "")
        transfers[t] = out
    return career, transfers


# ── Market model ─────────────────────────────────────────────────────────────

def team_strength(trow, k=10, prior=1.4):
    """Points per match as a team-strength input. A season in progress is shrunk toward an average
    side by matches played: 2.6 a game after 15 matches is mostly luck of the draw, and the model
    would otherwise price a whole squad off it."""
    if not trow or trow["ppm"] is None:
        return None
    if not trow["current"]:
        return trow["ppm"]
    return round((trow["ppm"] * trow["p"] + prior * k) / (trow["p"] + k), 3)


def market_model(sample):
    """log(estimated value) ~ performance in role, minutes share, age, age², league, role, contract
    years left, team points per match. Five-fold cross-validated (folds by player id hash), so a
    player's own value never helps predict it. Returns coefficients, fit and each player's prediction."""
    feats = ["perf", "share", "age", "age2", "contract", "noContract", "ppm"] + [f"lg:{l}" for l in ["LL", "SA", "BL", "L1"]] + \
            [f"role:{k}" for k in RKEYS[1:]]

    def x_of(s):
        v = dict(perf=s["perf"] / 100, share=s["share"], age=(s["age"] - 25) / 5, age2=((s["age"] - 25) / 5) ** 2,
                 contract=min(s["contract"], 5) if s["contract"] is not None else 0, noContract=1 if s["contract"] is None else 0,
                 ppm=s["ppm"] if s["ppm"] is not None else 1.4)
        for l in ["LL", "SA", "BL", "L1"]:
            v[f"lg:{l}"] = 1 if s["league"] == l else 0
        for k in RKEYS[1:]:
            v[f"role:{k}"] = 1 if s["role"] == k else 0
        return [1.0] + [float(v[f]) for f in feats]

    X = np.array([x_of(s) for s in sample])
    y = np.log([s["value"] for s in sample])
    fold = np.array([zlib.crc32(s["pid"].encode()) % 5 for s in sample])
    pred = np.zeros(len(y))
    for k in range(5):
        tr = fold != k
        beta, *_ = np.linalg.lstsq(X[tr], y[tr], rcond=None)
        pred[~tr] = X[~tr] @ beta
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    r2 = 1 - ((y - pred) ** 2).sum() / ((y - y.mean()) ** 2).sum()
    return dict(features=["intercept"] + feats, coef=[round(float(b), 6) for b in beta], r2cv=round(float(r2), 3), n=len(y),
                rmse=round(float(np.sqrt(((y - pred) ** 2).mean())), 3)), pred, x_of


# ── Main ─────────────────────────────────────────────────────────────────────

def main():
    db = sqlite3.connect(DB)
    idx, teams, cw = load()
    metrics = [m["key"] for m in idx["meta"]["metrics"]]
    invert = [m["key"] in idx["meta"]["invert"] for m in idx["meta"]["metrics"]]
    cols = idx["meta"]["columns"]
    rows = []
    for r in idx["rows"]:
        d = dict(zip(cols, r))
        d["skey"] = d["id"].split(":")[1]
        d["pid"] = d["id"].split(":")[0]
        d["start"] = int(d["season"][:4])
        rows.append(d)
    team_of = main_teams(db)
    heat = heat_features(db)
    G = group_scores(rows, metrics, heat)
    fits, prim, sec, conf = classify(G, rows)
    hist = histograms(rows, prim, metrics)
    base = fit_base(fits, rows)
    perf = [perf_in(ROLES[p], r["z"], hist, metrics, invert) if p is not None else None for r, p in zip(rows, prim)]
    print(f"{len(rows):,} player-seasons; roles: " + ", ".join(f"{RKEYS[k]} {v}" for k, v in sorted(Counter(p for p in prim if p is not None).items())))
    print("confidence:", Counter(CONF[c] for c in conf if c is not None))

    # ── players: identity, age now, market value, contract, current club
    sq = {}
    for r in db.execute("select id, date_of_birth, market_value, contract_until, current_team_id, current_team_name, preferred_foot from squads_now"):
        sq[r[0][3:]] = r
    dobs = dict((k[3:], v) for k, v in db.execute("select id, date_of_birth from players"))
    team_rows = {t["id"]: t for t in teams["rows"]}
    cur_teams = {t["tid"] for t in teams["rows"] if t["current"]}
    players = {}
    tm_ids = {}
    for pid in sorted({r["pid"] for r in rows} | set(sq)):
        x = cw["players"].get(pid)
        tm_id, cf = (x[0], x[1]) if x else (None, "u")
        dob = (sq[pid][1] if pid in sq else None) or dobs.get(pid)
        age = math.floor(years(dob[:10], VALUE_DATE)) if dob else None
        s = sq.get(pid)
        cur = s[4][3:] if s and s[4] and s[4][3:] in cur_teams else None
        players[pid] = [dob[:10] if dob else None, age,
                        int(s[2]) if s and s[2] else None,  # estimated market value (EUR); 0 or missing -> null
                        s[3][:10] if s and s[3] else None,
                        cur, s[5] if s and cur else None, s[6] if s else None, tm_id, cf]
        if tm_id:
            tm_ids[pid] = tm_id
    current = {p for p, v in players.items() if v[4]}
    print(f"players: {len(players):,}; in current top-five squads {len(current):,}; with a value {sum(1 for p in current if players[p][2]):,}; "
          f"with a contract date {sum(1 for p in current if players[p][3]):,}")

    # ── Transfermarkt shards
    career, transfers = tm_data(set(tm_ids.values()))
    shards = [dict() for _ in range(NSHARD)]
    n_fee = n_moves = 0
    for pid, t in sorted(tm_ids.items()):
        tr = transfers.get(t, [])
        n_moves += len(tr)
        n_fee += sum(1 for m in tr if m[5] == "paid" and m[6])
        shards[zlib.crc32(pid.encode()) % NSHARD][pid] = dict(tm=t, conf=players[pid][8], transfers=tr,
                                                               career=sorted(career.get(t, []), key=lambda c: (c[0], c[1] == "UCL")))
    size = sum(write(f"recruit/tm/{n:02d}.json", s) for n, s in enumerate(shards))
    print(f"tm shards: {size / 1e6:.1f} MB; {n_moves:,} moves, {n_fee:,} with a paid fee")

    # ── market sample: current squad players, stats from 2025/26 (or 2026/27 if they've already played 900)
    league_minutes = {t["id"]: t["pData"] * 90 for t in teams["rows"]}
    by_pid = defaultdict(list)
    for i, r in enumerate(rows):
        by_pid[r["pid"]].append(i)
    sample = []
    for pid in sorted(current):
        v = players[pid]
        if not v[2] or v[1] is None:
            continue
        cands = [i for i in by_pid.get(pid, []) if rows[i]["start"] in (2025, 2026) and rows[i]["min"] >= REG and perf[i] is not None]
        if not cands:
            continue
        i = max(cands, key=lambda i: (rows[i]["start"] == 2025, rows[i]["min"]))
        tid = team_of.get(rows[i]["id"])
        trow = team_rows.get(f"{tid}:{rows[i]['skey']}") if tid else None
        sample.append(dict(pid=pid, i=i, value=v[2], perf=perf[i], age=v[1], league=rows[i]["league"], role=RKEYS[prim[i]],
                           share=min(1.0, rows[i]["min"] / league_minutes[trow["id"]]) if trow else rows[i]["min"] / (38 * 90),
                           contract=max(0.0, years(VALUE_DATE, v[3])) if v[3] else None, ppm=team_strength(trow)))
    model, pred, x_of = market_model(sample)
    print(f"market model: n {model['n']}, cross-validated R² {model['r2cv']}, rmse {model['rmse']}")
    market = []
    for s, p in zip(sample, pred):
        market.append([s["i"], round(float(p), 4), round(float(math.log(s["value"]) - p), 4), round(s["share"], 4),
                       None if s["contract"] is None else round(s["contract"], 3), s["ppm"]])

    # ── recruit index
    out_rows = []
    for i, r in enumerate(rows):
        h = heat.get(r["id"])
        out_rows.append([prim[i], sec[i], conf[i], [None if f is None else int(round(f * QZ)) for f in fits[i]],
                         None if perf[i] is None else round(perf[i], 2), team_of.get(r["id"]),
                         None if h is None else round(h[0], 1), None if h is None else round(h[1], 1)])
    cw_audit = cw["meta"]["audit"]
    cov = dict(rows=len(rows), withRole=sum(p is not None for p in prim), withHeat=sum(1 for r in rows if r["id"] in heat),
               byConfidence=dict(Counter(CONF[c] for c in conf if c is not None)),
               players=len(players), current=len(current),
               currentWithStats=sum(1 for p in current if any(rows[i]["min"] >= 600 for i in by_pid.get(p, []))),
               currentWithValue=sum(1 for p in current if players[p][2]), currentWithContract=sum(1 for p in current if players[p][3]),
               currentMatchedTM=sum(1 for p in current if players[p][7]),
               crosswalk=cw_audit, tmMoves=n_moves, tmPaidFees=n_fee, marketSample=len(sample))
    meta = dict(valueDate=VALUE_DATE, currentStart=CURRENT_START, reg=REG, zb=ZB,
                roles=[{k: r[k] for k in ("key", "label", "short", "family", "groups", "blurb")} | dict(
                    comp=[list(c) for c in r["comp"]], keyMetrics=r["key_metrics"], peers=sum(1 for p, x in zip(prim, rows) if p == i and x["min"] >= REG))
                       for i, r in enumerate(ROLES)],
                families=[dict(key=k, label=l) for k, l in FAMILIES], conf=CONF, groups={g: v for g, v in GROUPS.items()},
                hist=hist, fitBase=base, model=model, coverage=cov,
                columns=dict(rows=["role", "role2", "conf", "fits", "perf", "team", "width", "height"],
                             players=["dob", "ageNow", "value", "contract", "club", "clubName", "foot", "tm", "idConf"],
                             market=["row", "pred", "resid", "share", "contractYears", "ppm"]))
    size = write("recruit/index.json", dict(meta=meta, rows=out_rows, players=players, market=market))
    print(f"recruit/index.json: {size / 1e6:.2f} MB")

    squads(rows, prim, perf, players, team_of, teams, by_pid, metrics, invert, hist)
    fixtures(rows, prim, sec, fits, perf, players, team_of, teams, metrics, invert, hist, base, idx, x_of, sample, model)


# ── Squad audit ──────────────────────────────────────────────────────────────

SHARE_KEYS = ["goals", "assists"]
# Team-style rules for "possible mismatch": when a side is well above its league on a style
# dimension, the stat that style leans on, for the families that carry it.
STYLE_RULES = [("control", ["cb", "cm"], "pass_pct", "keeps the ball more than most"),
               ("direct", ["cb", "cm"], "long_pct", "plays more directly than most"),
               ("creation", ["wide", "am", "cf"], "key_passes", "creates more chances than most"),
               ("defence", ["fb", "cm"], "tackles", "defends more actively than most"),
               ("duels", ["cb", "cf"], "duel_pct", "wins more of its duels than most")]
DEPTH_MIN = 600     # a recent season of 600+ league minutes counts a player towards depth
DROP_GAP = 25       # points of performance-in-role between first choice and the best alternative
WEAK_PCT = 30       # first choice below this performance-in-role percentile
RELY_SHARE = dict(goals=0.30, assists=0.30)
STYLE_DIM, STYLE_PCT = 0.75, 30


def squads(rows, prim, perf, players, team_of, teams, by_pid, metrics, invert, hist):
    """Per current club: its squad by role family, and findings, each tagged with what kind of
    problem it is (depth, drop-off, individual, reliance, departure, possible style mismatch) and
    the numbers behind it. Goalkeepers aren't covered: the data has no goalkeeping stats."""
    cur_rows = {t["tid"]: t for t in teams["rows"] if t["current"]}
    last = {t["tid"]: t for t in teams["rows"] if t["start"] == CURRENT_START - 1}
    fam_of = {i: r["family"] for i, r in enumerate(ROLES)}

    def latest(pid):
        c = [i for i in by_pid.get(pid, []) if rows[i]["start"] >= CURRENT_START - 1 and rows[i]["min"] >= DEPTH_MIN and prim[i] is not None]
        return max(c, key=lambda i: (rows[i]["start"], rows[i]["min"], rows[i]["id"])) if c else None

    squads_ = defaultdict(list)
    for pid, v in players.items():
        if v[4]:
            squads_[v[4]].append(pid)
    fam_counts = defaultdict(list)
    for tid, pids in sorted(squads_.items()):
        c = Counter(fam_of[prim[i]] for i in (latest(p) for p in pids) if i is not None)
        for f, _ in FAMILIES:
            fam_counts[f].append(c[f])
    typical = {f: dict(median=float(np.median(v)), p25=float(np.percentile(v, 25))) for f, v in fam_counts.items()}

    def pct(i, metric):
        k = metrics.index(metric)
        return pct_good(hist[RKEYS[prim[i]]][metric], rows[i]["z"][k], invert[k])

    n = 0
    all_findings = Counter()
    for tid, pids in sorted(squads_.items()):
        trow, lrow = cur_rows.get(tid), last.get(tid)
        members = []
        for p in sorted(pids):
            i = latest(p)
            cur_i = [j for j in by_pid.get(p, []) if rows[j]["start"] == CURRENT_START and team_of.get(rows[j]["id"]) == tid]
            members.append(dict(pid=p, row=i, family=fam_of[prim[i]] if i is not None else None, curMin=sum(rows[j]["min"] for j in cur_i)))
        fam = defaultdict(list)
        for m in members:
            if m["family"]:
                fam[m["family"]].append(m)
        for f in fam:  # first choice: most league minutes for this club this season, then most recent minutes
            fam[f].sort(key=lambda m: (-m["curMin"], -rows[m["row"]]["min"], m["pid"]))
        findings = []
        for f, _ in FAMILIES:
            ms = fam.get(f, [])
            if len(ms) < typical[f]["p25"] or not ms:
                findings.append(dict(type="depth", family=f, have=len(ms), median=typical[f]["median"]))
            if not ms:
                continue
            first = ms[0]
            pf = perf[first["row"]]
            if pf is not None and pf < WEAK_PCT and rows[first["row"]]["min"] >= REG:
                findings.append(dict(type="individual", family=f, row=first["row"], perf=round(pf, 1)))
            if len(ms) > 1:
                alts = [m for m in ms[1:] if perf[m["row"]] is not None]
                best_alt = max(alts, key=lambda m: perf[m["row"]]) if alts else None
                if best_alt and pf is not None and pf - perf[best_alt["row"]] >= DROP_GAP:
                    findings.append(dict(type="dropoff", family=f, row=first["row"], alt=best_alt["row"], gap=round(pf - perf[best_alt["row"]], 1)))
        # Reliance and departures, from last season's league output for this club.
        shares, left = [], []
        if lrow:
            sk = lrow["id"].split(":")[1]
            team_season = [i for i, r in enumerate(rows) if r["skey"] == sk and team_of.get(r["id"]) == tid]
            left = [i for i in team_season if rows[i]["min"] >= REG and rows[i]["pid"] not in pids]
            for key in SHARE_KEYS:
                total = lrow["gf"] if key == "goals" else sum(rows[i][key] for i in team_season)
                if total < 10:
                    continue
                top = sorted(team_season, key=lambda i: (-rows[i][key], rows[i]["id"]))[:3]
                shares.append(dict(key=key, total=total, top=[[i, rows[i][key]] for i in top]))
                lead = top[0]
                if rows[lead][key] / total >= RELY_SHARE[key]:
                    findings.append(dict(type="reliance", key=key, row=lead, share=round(rows[lead][key] / total, 3),
                                         stayed=rows[lead]["pid"] in pids))
            lost = {key: sum(rows[i][key] for i in left) for key in SHARE_KEYS}
            lost_min = sum(rows[i]["min"] for i in left)
            if left and (lrow["gf"] and lost["goals"] / lrow["gf"] >= 0.25 or lost_min >= 6000):
                findings.append(dict(type="departed", rows=left, goals=lost["goals"], goalShare=round(lost["goals"] / lrow["gf"], 3) if lrow["gf"] else None,
                                     minutes=lost_min))
        # Possible style mismatch: the side's style leans on a stat its first choice is weak at.
        style_row = trow if trow and trow.get("dims") and trow["pData"] >= 10 else lrow
        if style_row and style_row.get("dims"):
            dims = dict(zip([d["key"] for d in teams["meta"]["dims"]], style_row["dims"]))
            for dim, fams, metric, words in STYLE_RULES:
                if dims.get(dim) is None or dims[dim] < STYLE_DIM:
                    continue
                for f in fams:
                    if fam.get(f):
                        i = fam[f][0]["row"]
                        p_ = pct(i, metric)
                        if p_ is not None and p_ < STYLE_PCT:
                            findings.append(dict(type="style", family=f, row=i, dim=dim, dimScore=round(dims[dim], 2), metric=metric,
                                                 pct=round(p_, 1), words=words, teamSeason=style_row["id"]))
        all_findings.update(x["type"] for x in findings)
        write(f"recruit/squads/{tid}.json", dict(tid=tid, current=trow["id"] if trow else None, last=lrow["id"] if lrow else None,
                                                  members=members, left=left, shares=shares, findings=findings, typical=typical))
        n += 1
    print(f"squad files: {n}; findings {dict(all_findings)}")
    return typical


# ── Fixtures for the browser ────────────────────────────────────────────────

def fixtures(rows, prim, sec, fits, perf, players, team_of, teams, metrics, invert, hist, base, idx, x_of, sample, model):
    """Answers computed here, independently of the browser's code, for test/scoutlab-recruit.test.js."""
    ids = {r["id"]: i for i, r in enumerate(rows)}
    w = idx["meta"]["weights"]
    gap = idx["meta"]["gap"]
    tmeta = teams["meta"]
    tw = [m["weight"] for m in tmeta["metrics"]]
    tgap = [m["gap"] for m in tmeta["metrics"]]
    trows = {t["id"]: t for t in teams["rows"]}
    tz = lambda t: [None if v is None else v / tmeta["qz"] for v in t["z"]]
    out = dict(roles={}, perf={}, replace=[], market=[])
    for name in ["Rodri", "Mohamed Salah", "Virgil van Dijk", "Trent Alexander-Arnold", "Erling Haaland", "Bukayo Saka", "N'Golo Kanté", "Kevin De Bruyne"]:
        c = [i for i, r in enumerate(rows) if r["name"] == name and r["min"] >= REG]
        for i in c:
            out["roles"][rows[i]["id"]] = [RKEYS[prim[i]] if prim[i] is not None else None, RKEYS[sec[i]] if sec[i] is not None else None]
    for i in range(0, len(rows), 997):
        out["perf"][rows[i]["id"]] = {RKEYS[ri]: perf_in(ROLES[ri], rows[i]["z"], hist, metrics, invert) for ri in range(len(ROLES))}

    # The browser only has the published (quantised) fits, so the reference answers use them too.
    fits = [[None if f is None else round(f * QZ) / QZ for f in fr] for fr in fits]
    cur_league = {t["tid"]: t["league"] for t in teams["rows"] if t["current"]}

    def zf(i):
        return [None if v is None else v / QZ for v in rows[i]["z"]]

    def replace(target, budget=None, age=(None, None), stage="peak", leagues=None, min_min=900, dest=None, wts=None, role=None):
        wts = wts or dict(role=3, perf=3, age=1, value=2, context=1)
        t = ids[target]
        ri = RKEYS.index(role) if role else prim[t]
        tval = players[rows[t]["pid"]][2]
        tteam = trows.get(f"{team_of.get(rows[t]['id'])}:{rows[t]['skey']}")
        dteam = next((x for x in teams["rows"] if x["tid"] == dest and x["current"]), None) if dest else None
        ref_team = dteam or tteam
        res = []
        by_pid = defaultdict(list)
        for i, r in enumerate(rows):
            by_pid[r["pid"]].append(i)
        for pid, v in sorted(players.items()):
            if not v[4] or pid == rows[t]["pid"] or (dest and v[4] == dest):
                continue
            c = [i for i in by_pid.get(pid, []) if rows[i]["min"] >= min_min and rows[i]["start"] >= CURRENT_START - 1]
            if not c:
                continue
            i = max(c, key=lambda i: (rows[i]["start"], rows[i]["min"], rows[i]["id"]))
            if fits[i][ri] is None or fits[i][ri] < 0:
                continue
            a = v[1]
            if a is None or (age[0] is not None and a < age[0]) or (age[1] is not None and a > age[1]):
                continue
            if budget is not None and (v[2] is None or v[2] > budget):
                continue
            if leagues and cur_league.get(v[4]) not in leagues:  # the league he plays in now
                continue
            shared = [k for k in range(len(ROLES)) if fits[t][k] is not None and fits[i][k] is not None]
            role_sim = None
            if shared:
                d = sum(abs(fits[t][k] - fits[i][k]) for k in shared) / len(shared)
                b = sum(base[RKEYS[k]] for k in shared) / len(shared)
                role_sim = max(0.0, min(100.0, 100 * (1 - d / b)))
            style = sim100(zf(t), zf(i), w, gap)
            comp_role = None if role_sim is None and style is None else (
                (role_sim + style) / 2 if role_sim is not None and style is not None else (role_sim if role_sim is not None else style))
            comp_perf = perf_in(ROLES[ri], rows[i]["z"], hist, metrics, invert)
            band = dict(young=(17, 23), peak=(24, 28), experienced=(29, 40)).get(stage)
            comp_age = None if band is None else max(0.0, 100 - 20 * max(0, band[0] - a, a - band[1]))
            if v[2] is None:
                comp_val = None
            elif budget is not None:
                comp_val = 100 - 60 * max(0.0, min(1.0, (v[2] / budget - 0.25) / 0.75))
            elif tval:
                comp_val = 100 * max(0.0, min(1.0, (math.log(2) - math.log(v[2] / tval)) / math.log(4)))
            else:
                comp_val = None
            cteam = trows.get(f"{team_of.get(rows[i]['id'])}:{rows[i]['skey']}")
            comp_ctx = sim100(tz(ref_team), tz(cteam), tw, tgap) if ref_team and cteam else None
            comps = dict(role=comp_role, perf=comp_perf, age=comp_age, value=comp_val, context=comp_ctx)
            num = sum(wts[k] * c_ for k, c_ in comps.items() if c_ is not None)
            den = sum(wts[k] for k, c_ in comps.items() if c_ is not None)
            if not den:
                continue
            res.append(dict(id=rows[i]["id"], overall=num / den, **comps))
        res.sort(key=lambda x: (-x["overall"], x["id"]))
        return res

    scen = [dict(target=next(r["id"] for r in reversed(rows) if r["name"] == "Rodri" and r["min"] >= REG), budget=60_000_000),
            dict(target=next(r["id"] for r in reversed(rows) if r["name"] == "Bukayo Saka" and r["min"] >= REG), stage="young",
                 leagues=["PL", "BL"], dest="7938", wts=dict(role=2, perf=3, age=2, value=0, context=2)),
            dict(target=next(r["id"] for r in reversed(rows) if r["name"] == "Virgil van Dijk" and r["min"] >= REG), age=(20, 26), stage="any", min_min=1200)]
    for s in scen:
        res = replace(**s)
        out["replace"].append(dict(params=s, n=len(res), top=[{k: (round(v, 6) if isinstance(v, float) else v) for k, v in x.items()} for x in res[:15]]))
    for s, row in zip(sample[:40], range(40)):
        out["market"].append(dict(pid=s["pid"], x=x_of(s)))
    (ROOT / "test/fixtures/scoutlab-recruit.json").write_text(json.dumps(clean(out), indent=1))
    print("fixtures written:", [len(r["top"]) for r in out["replace"]], [r["n"] for r in out["replace"]])


if __name__ == "__main__":
    main()

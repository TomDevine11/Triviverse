"""Raw Wyscout files -> data/scout-lab/player_seasons.csv (the transformed layer).

Run:  scripts/scout-lab/fetch.sh && python scripts/scout-lab/build_dataset.py
Also writes split-half rows (odd / even matches) for the validation step, and
quality.json: cross-checks against the independent Transfermarkt records already
in this repo.
"""
import json
import re
import unicodedata
import zipfile
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.model_selection import cross_val_predict
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import events as E
from metrics import METRICS

ROOT = Path(__file__).resolve().parents[2]
RAW, OUT = ROOT / "data/scout-lab/raw", ROOT / "data/scout-lab"
SEASON = dict(id="2017", label="2017/18")
LEAGUE = "England"
XG_LEAGUES = ["England", "Spain", "Italy", "Germany", "France"]  # more shots = a better xG model

# Wyscout team name -> Transfermarkt team id (as used in src/data/canonical) and display name.
TEAMS = {
    "Arsenal": ("11", "Arsenal"), "AFC Bournemouth": ("989", "Bournemouth"),
    "Brighton & Hove Albion": ("1237", "Brighton"), "Burnley": ("1132", "Burnley"),
    "Chelsea": ("631", "Chelsea"), "Crystal Palace": ("873", "Crystal Palace"),
    "Everton": ("29", "Everton"), "Huddersfield Town": ("1110", "Huddersfield"),
    "Leicester City": ("1003", "Leicester City"), "Liverpool": ("31", "Liverpool"),
    "Manchester City": ("281", "Manchester City"), "Manchester United": ("985", "Manchester United"),
    "Newcastle United": ("762", "Newcastle United"), "Southampton": ("180", "Southampton"),
    "Stoke City": ("512", "Stoke City"), "Swansea City": ("2288", "Swansea City"),
    "Tottenham Hotspur": ("148", "Tottenham"), "Watford": ("1010", "Watford"),
    "West Bromwich Albion": ("984", "West Brom"), "West Ham United": ("379", "West Ham"),
}


NICKNAMES = {7941: "50935", 55979: "52059"}  # Wyscout id -> Transfermarkt id, for players registered under a nickname


def decode(s):
    """The source stores accents as literal \\uXXXX text."""
    return re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s or "").strip()


def norm(s):
    s = unicodedata.normalize("NFD", s.replace("ø", "o").replace("Ø", "O").replace("ł", "l").replace("ı", "i").replace("ß", "ss").replace("đ", "d"))
    return re.sub(r"[^a-z ]+", " ", "".join(c for c in s if not unicodedata.combining(c)).lower()).strip()


def load_events(league, shots_only=False):
    ev = json.load(zipfile.ZipFile(RAW / "events.zip").open(f"events_{league}.json"))
    if shots_only:
        ev = [e for e in ev if e["eventName"] == "Shot" or e["subEventName"] == "Free kick shot"]
    return E.flatten(ev)


def fit_xg(df):
    frames = [df[df.is_shot]] + [load_events(l, True) for l in XG_LEAGUES if l != LEAGUE]
    shots = pd.concat(frames, ignore_index=True)
    X, y = E.shot_features(shots), shots.goal.astype(int).values
    model = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=2000))
    p = cross_val_predict(model, X, y, cv=10, method="predict_proba")[:, 1]
    model.fit(X, y)
    base = np.full(len(y), y.mean())
    bins = pd.qcut(p, 10, labels=False)
    report = dict(shots=int(len(y)), goals=int(y.sum()), auc=round(roc_auc_score(y, p), 3),
                  logLoss=round(log_loss(y, p), 4), logLossBaseline=round(log_loss(y, base), 4),
                  brier=round(brier_score_loss(y, p), 4),
                  calibration=[[round(float(p[bins == b].mean()), 3), round(float(y[bins == b].mean()), 3)] for b in range(10)])
    return model, report


def count(df, carries, apps, xg_model):
    """Player-match count table."""
    df["xg"] = 0.0
    shots = df.is_shot
    df.loc[shots, "xg"] = xg_model.predict_proba(E.shot_features(df[shots]))[:, 1]

    ok_pass = df.is_pass & df.acc
    moves = pd.concat([
        df.loc[df.is_pass, ["x", "y", "ex", "ey"]].assign(ok=df.acc[df.is_pass]),
        carries[["x", "y", "ex", "ey"]].assign(ok=True)])
    xt, cell = E.fit_xt(moves, df[shots])
    gain = lambda d: np.maximum(xt[cell(d.ex, d.ey)] - xt[cell(d.x, d.y)], 0)

    plen = np.hypot(df.ex - df.x, df.ey - df.y)
    open_assist = {}
    for s, p in E.shot_assists(df).items():
        if df.is_pass.iat[p]:
            open_assist[p] = open_assist.get(p, 0) + df.xg.iat[s]
    df["xa"] = pd.Series(open_assist).reindex(df.index).fillna(0)
    df["chance"] = df.index.isin(list(open_assist))

    b = df.on_ball
    c = pd.DataFrame({
        "match": df.match, "player": df.player,
        "xa": df.xa, "chances": df.chance,
        "box_passes": ok_pass & E.in_box(df.ex, df.ey) & ~E.in_box(df.x, df.y),
        "crosses": df["sub"] == "Cross",
        "smart_passes": df.is_pass & ((df["sub"] == "Smart pass") | df.through),
        "passes": ok_pass, "passes_n": df.is_pass,
        "pass_len_sum": plen.where(ok_pass, 0),
        "fwd": df.is_pass & (df.ex - df.x >= 5),
        "prog_passes": ok_pass & E.is_progressive(df.x, df.y, df.ex, df.ey),
        "takeons": (df["sub"] == "Ground attacking duel") & df.takeon & df.acc,
        "xt": pd.Series(gain(df), index=df.index).where(ok_pass, 0),
        "npxg": df.xg, "shots": shots, "shots_n": shots,
        "goals": df.goal & (shots | (df["sub"] == "Penalty")),
        "pens": df.goal & (df["sub"] == "Penalty"),
        "assists": df.assist,
        "box_touches": b & E.in_box(df.x, df.y),
        "interceptions": df.interception,
        "def_duels": df["sub"] == "Ground defending duel",
        "def_duels_n": df["sub"] == "Ground defending duel",
        "def_duels_ok": (df["sub"] == "Ground defending duel") & df.acc,
        "clearances": df["sub"] == "Clearance",
        "aerials": df["sub"] == "Air duel",
        "aerials_n": (df["sub"] == "Air duel") & (df.won | df.lost),
        "aerials_w": (df["sub"] == "Air duel") & df.won,
        "touches": b, "x_sum": df.x.where(b, 0), "w_sum": (df.y - E.W / 2).abs().where(b, 0),
    })
    c = c[c.player != 0].groupby(["match", "player"]).sum().astype(float)
    gk = carries.assign(prog=(E.goal_dist(carries.x, carries.y) - E.goal_dist(carries.ex, carries.ey) >= 10) & (carries.ex > E.L / 2),
                        g=gain(carries)).groupby(["match", "player"])[["prog", "g"]].sum()
    c["prog_carries"] = gk["prog"].reindex(c.index).fillna(0).astype(float)
    c["xt"] = c.xt + gk["g"].reindex(c.index).fillna(0)

    # What happened while this player was on the pitch.
    tl = {k: np.sort(g.minute.values) for k, g in df[b].groupby(["match", "team"])}
    on = lambda match, team, lo, hi: np.searchsorted(tl[(match, team)], hi, "right") - np.searchsorted(tl[(match, team)], lo, "left")
    a = apps.copy()
    a["team_touches"] = [on(r.match, r.team, r.on, r.off) for r in a.itertuples()]
    a["opp_touches"] = [on(r.match, r.opp, r.on, r.off) for r in a.itertuples()]
    return a.merge(c.reset_index(), on=["match", "player"], how="left").fillna(0)


SUMS = None


def to_metrics(g, opp_rate):
    """Summed counts -> the catalogue's metrics. Rates below their sample floor become NaN."""
    n90 = g.minutes / 90
    adj = opp_rate / (g.opp_touches / n90)  # >1 when the opposition saw little of the ball
    r = pd.DataFrame(index=g.index)
    for k in ("xa", "chances", "box_passes", "crosses", "smart_passes", "passes", "prog_passes",
              "prog_carries", "takeons", "xt", "npxg", "shots", "box_touches", "aerials", "touches"):
        r[k] = g[k] / n90
    for k in ("interceptions", "def_duels", "clearances"):
        r[k] = g[k] / n90 * adj
    div = lambda a, b: a / b.where(b > 0)
    r["pass_pct"] = div(g.passes, g.passes_n) * 100
    r["pass_len"] = div(g.pass_len_sum, g.passes)
    r["fwd_pct"] = div(g.fwd, g.passes_n) * 100
    r["xg_shot"] = div(g.npxg, g.shots_n)
    r["duel_pct"] = div(g.def_duels_ok, g.def_duels_n) * 100
    r["aerial_pct"] = div(g.aerials_w, g.aerials_n) * 100
    r["touch_share"] = div(g.touches, g.team_touches) * 100
    r["height"] = div(g.x_sum, g.touches)
    r["width"] = div(g.w_sum, g.touches)
    for m in METRICS:
        if m["n"]:
            r.loc[g[m["n"]] < m["min_n"], m["key"]] = np.nan
    return r[[m["key"] for m in METRICS]]


def season_table(pm, opp_rate):
    num = pm.drop(columns=["match", "team", "opp", "player", "on", "off", "started"]).columns
    g = pm.groupby("player")[list(num)].sum()
    g["apps"], g["starts"] = pm.groupby("player").size(), pm.groupby("player").started.sum()
    mins = pm.groupby(["player", "team"]).minutes.sum().reset_index().sort_values("minutes", ascending=False)
    teams = mins.groupby("player").team.apply(list)
    met = to_metrics(g, opp_rate)
    keep = g[["minutes", "apps", "starts", "goals", "pens", "assists", "shots_n", "passes_n", "def_duels_n", "aerials_n"]]
    return keep.join(met.add_prefix("m_")).assign(teams=teams)


def link_identities(tab, players):
    """Wyscout id -> Triviverse canonical id (tm:NNN). Same club + season is required;
    within that squad, names are scored and appearances/goals break ties."""
    data = ROOT / "src/data"
    reg = {p["id"]: p for p in json.load(open(data / "canonical/players.registry.json"))}
    perf = json.load(open(data / "football501/performance.GB1.generated.json"))["performance"]
    squads = json.load(open(data / "football501/squads.GB1.generated.json"))["squads"]
    by_team, tot = {}, {}
    for pid, tid, sid, apps, goals in perf:
        if sid == SEASON["id"]:
            by_team.setdefault(tid, {})[pid] = (apps, goals)
            a = tot.get(pid, (0, 0))
            tot[pid] = (a[0] + apps, a[1] + goals)
    last = {}
    for pid, tid, sid in squads:
        if sid > last.get(pid, ("", ""))[0]:
            last[pid] = (sid, tid)
    links = {wy: (pid, 1.0) for wy, pid in NICKNAMES.items() if wy in tab.index}
    used = {pid: wy for wy, (pid, _) in links.items()}
    cands = []
    for wy, row in tab.iterrows():
        p = players[wy]
        full, shrt, last_n = norm(p["full"]), norm(p["short"]), norm(p["last"])
        for t in row.teams:
            for pid, (apps, goals) in by_team.get(TEAMS[t][0], {}).items():
                names = [norm(n) for n in [reg[f"tm:{pid}"]["displayName"], *reg[f"tm:{pid}"].get("aliases", [])]]
                best = 0
                for n in names:
                    toks, ftoks = set(n.split()), set((full + " " + shrt).split())
                    overlap = len(toks & ftoks) / len(toks)
                    best = max(best, overlap, SequenceMatcher(None, n, full).ratio(), SequenceMatcher(None, n.split()[-1], last_n).ratio() * .85)
                    if n.split()[-1] == full.split()[-1]:
                        best = max(best, 0.7)
                near = 0.15 * (abs(apps - row.apps) <= 1) + 0.1 * (goals == row.goals)
                if best >= 0.6:
                    cands.append((best + near, wy, pid))
    for score, wy, pid in sorted(cands, reverse=True):
        if wy not in links and pid not in used:
            links[wy], used[pid] = (pid, round(score, 2)), wy
    return links, tot, last, reg


def main():
    print("events…")
    df = load_events(LEAGUE)
    matches = json.load(zipfile.ZipFile(RAW / "matches.zip").open(f"matches_{LEAGUE}.json"))
    teams = {t["wyId"]: decode(t["name"]) for t in json.load(open(RAW / "teams.json"))}
    players = {}
    for p in json.load(open(RAW / "players.json")):
        f, l = decode(p["firstName"]), decode(p["lastName"])
        players[p["wyId"]] = dict(full=f"{f} {l}".strip(), last=l, short=decode(p["shortName"]), role=p["role"]["code3"],
                                  born=p["birthDate"], height_cm=p["height"] or None, foot=p["foot"] or None,
                                  nat=decode((p["passportArea"] or {}).get("name", "")))
    apps = E.appearances(matches)
    print("xG…")
    xg_model, xg_report = fit_xg(df)
    carries = E.infer_carries(df)
    print("counts…")
    pm = count(df, carries, apps, xg_model)
    pm["team"] = pm.team.map(teams)
    opp_rate = pm.opp_touches.sum() / (pm.minutes.sum() / 90)

    tab = season_table(pm, opp_rate)
    order = {m: i for i, m in enumerate(sorted(pm.match.unique()))}
    halves = [season_table(pm[pm.match.map(order) % 2 == h], opp_rate).assign(half=h) for h in (0, 1)]

    links, tot, last, reg = link_identities(tab, players)
    tab["tm"] = [links.get(i, (None,))[0] for i in tab.index]
    tab["name"] = [reg[f"tm:{t}"]["displayName"] if t else players[i]["full"] for i, t in zip(tab.index, tab.tm)]
    for k in ("role", "born", "height_cm", "foot", "nat"):
        tab[k] = [players[i][k] for i in tab.index]
    tab["club"] = [" / ".join(TEAMS[t][1] for t in ts) for ts in tab.teams]
    tab["now"] = [(last.get(t, ("", ""))[1] if t and last.get(t, ("",))[0] == "2026" else "") for t in tab.tm]

    reg_min = tab[tab.minutes >= 450]
    linked = reg_min[reg_min.tm.notna()]
    d_apps = np.array([tot[r.tm][0] - r.apps for r in linked.itertuples()])
    d_goals = np.array([tot[r.tm][1] - r.goals for r in linked.itertuples()])
    quality = dict(
        matches=len(matches), events=int(len(df)), players=int(len(tab)), over450=int(len(reg_min)),
        linked=int(len(linked)), unlinked=[f"{r.name_} ({r.club})" for r in reg_min[reg_min.tm.isna()].rename(columns={"name": "name_"}).itertuples()],
        appsExact=round(float((d_apps == 0).mean()), 3), appsWithin1=round(float((abs(d_apps) <= 1).mean()), 3),
        goalsExact=round(float((d_goals == 0).mean()), 3), goalsWithin1=round(float((abs(d_goals) <= 1).mean()), 3),
        totalGoals=[int(tab.goals.sum()), int(df.own_goal.sum())],
        mismatches=[f"{r.name} apps {r.apps} vs {tot[r.tm][0]}, goals {int(r.goals)} vs {tot[r.tm][1]}" for r in linked.set_index(linked.name.values).rename_axis("i").itertuples() if abs(tot[r.tm][0] - r.apps) > 1 or abs(tot[r.tm][1] - r.goals) > 1],
        shotAssistsVsTags=[int(df.chance.sum()), int((df.keypass & df.is_pass).sum())], xg=xg_report)
    OUT.mkdir(parents=True, exist_ok=True)
    json.dump(quality, open(OUT / "quality.json", "w"), indent=1, ensure_ascii=False)
    num = tab.select_dtypes("number").columns
    tab[num] = tab[num].round(4)
    tab.drop(columns="teams").sort_index().to_csv(OUT / "player_seasons.csv", index_label="wy")
    h = pd.concat(halves).drop(columns="teams")
    h[h.select_dtypes("number").columns] = h.select_dtypes("number").round(4)
    h.sort_values("half", kind="stable").to_csv(OUT / "split_halves.csv", index_label="wy")
    print(json.dumps({k: v for k, v in quality.items()}, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()

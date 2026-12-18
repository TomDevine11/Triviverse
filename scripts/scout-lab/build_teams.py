#!/usr/bin/env python3
"""Team Lab: every top-five team-season, from the TheStatsAPI archive.

    python scripts/scout-lab/build_teams.py      (or npm run build:scout-lab, which runs both)

Writes src/scoutlab/data/teams/:
    index.json          one row per team-season: record, style scores, map position,
                        closest team-seasons, unusualness, style change, luck, halves,
                        plus the seven discovery questions, answered
    <teamId>.json       one file per club: every season's stats with league percentiles,
                        match-by-match results and league position, squad contribution
    shots/<skey>.json   every shot in a league-season (shootouts and own goals excluded),
                        filed under the shooting team, each with its opponent

Method, in brief (docs/scout-lab.md has the long version):
* Membership and final positions come from the league tables. Only regular-season league
  matches between two members count (no relegation play-offs).
* Every metric is a per-match value or a ratio of sums, and exists for a team-season only if
  its source covers at least 90% of the team's matches. Missing stays missing, never zero.
* Metrics are standardised within their league-season (all its teams), clipped at +-3 and
  stored as integers (x QZ). Similarity, unusualness and style change are computed on those
  rounded numbers, so the browser reproduces them exactly.
* Style and quality are kept apart: six style dimensions decide "plays like"; points, goal
  difference and shot share are a separate seventh dimension used only in Strength mode.
* Provider xG is used only from 2022/23, the first season it covers every league. No xG is
  estimated anywhere.
"""
import json
import math
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent))
from build_lab import BODY, DB, LEAGUES, OUT, PITCH_X, PITCH_Y, RESULT, SHORT, SITU, USABLE, label, season_coverage  # noqa: E402

TOUT = OUT / "teams"
ROOT = Path(__file__).resolve().parents[2]
QZ = 20            # standard scores stored as integers: round(z * QZ)
CLIP = 3
COVER = 0.9        # a metric needs its source in this share of a team's matches
RANK_MIN = 10      # current-season teams join rankings from this many matches
XG_FROM = 2022     # provider xG covers every league from 2022/23
SET_PIECE = {"corner", "free_kick", "set_piece", "throw_in_set_piece"}

# TheStatsAPI club names that differ from Transfermarkt's, which the site's crest lookup uses.
# Written to data/crests.json for the player pages too.
CREST_ALIAS = {
    "Wolverhampton": "Wolverhampton Wanderers", "Osasuna": "CA Osasuna", "FC Bayern München": "Bayern Munich",
    "Olympique Lyonnais": "Olympique Lyon", "1. FC Union Berlin": "1.FC Union Berlin", "TSG Hoffenheim": "TSG 1899 Hoffenheim",
    "RC Strasbourg": "RC Strasbourg Alsace", "1. FSV Mainz 05": "1.FSV Mainz 05", "Borussia M'gladbach": "Borussia Mönchengladbach",
    "Angers": "Angers SCO", "1. FC Köln": "1.FC Köln", "Mallorca": "RCD Mallorca", "VfL Bochum 1848": "VfL Bochum",
    "Auxerre": "AJ Auxerre", "Spezia": "Spezia Calcio", "1. FC Heidenheim": "1.FC Heidenheim 1846", "Bordeaux": "Girondins Bordeaux",
    "Deportivo La Coruña": "Deportivo A Coruña", "SV 07 Elversberg": "SV Elversberg",
}

DIMS = [
    ("control", "Control", "How much of the ball they have, and how safely they pass it"),
    ("direct", "Directness", "Long balls, crosses and quick entries into the final third"),
    ("creation", "Chances", "How many shots and clear chances they make, and from where"),
    ("quality", "Shot quality", "How close and how clear their chances are"),
    ("defence", "Defending", "How little they allow, and how much defending they do without the ball"),
    ("duels", "Duels", "Winning contests on the ground and in the air, and beating opponents"),
]
PM, PCT, M = "per match", "%", "m"
# key, dim, label, short, unit, decimals, invert (more = worse for the dimension), definition
METRICS = [
    ("possession", "control", "Possession", "Possession", PCT, 1, False, "Average share of the ball."),
    ("passes", "control", "Passes", "Passes", PM, 0, False, "Passes attempted per match."),
    ("pass_pct", "control", "Pass accuracy", "Pass acc.", PCT, 1, False, "Share of passes that found a team-mate."),
    ("long_share", "direct", "Long balls per 100 passes", "Long balls", "per 100 passes", 1, False,
     "Long balls attempted for every 100 passes (summed from the players' match stats)."),
    ("cross_share", "direct", "Crosses per 100 passes", "Crosses", "per 100 passes", 1, False,
     "Crosses attempted for every 100 passes (summed from the players' match stats)."),
    ("fte_share", "direct", "Final-third entries per 100 passes", "Final-third entries", "per 100 passes", 1, False,
     "Times the ball was moved into the final third, for every 100 passes."),
    ("shots", "creation", "Shots", "Shots", PM, 1, False, "Shots per match, penalties included."),
    ("box_share", "creation", "Shots from inside the box", "In the box", PCT, 1, False, "Share of shots taken inside the penalty area."),
    ("big_chances", "creation", "Big chances", "Big chances", PM, 2, False, "Chances the provider rates as clear, per match."),
    ("shot_dist", "quality", "Average shot distance", "Shot distance", M, 1, True,
     "Average distance of non-penalty shots from the goal, in metres. Only where every match's shots are recorded."),
    ("bc_per_shot", "quality", "Big chances per shot", "Big chances / shot", PCT, 1, False, "Big chances as a share of all shots."),
    ("shots_against", "defence", "Shots conceded", "Shots conceded", PM, 1, True, "Opponents' shots per match."),
    ("bc_against", "defence", "Big chances conceded", "Big chances conc.", PM, 2, True, "Opponents' big chances per match."),
    ("def_actions", "defence", "Tackles and interceptions", "Tackles + int.", "per match, possession-adjusted", 1, False,
     "Tackles plus interceptions per match, scaled to an opponent with half the ball (a team that rarely has the ball has more to defend)."),
    ("clearances", "defence", "Clearances", "Clearances", "per match, possession-adjusted", 1, False,
     "Clearances per match, scaled to an opponent with half the ball."),
    ("aerial_pct", "duels", "Aerial duels won", "Aerials won", PCT, 1, False, "Share of the match's aerial duels the team won."),
    ("ground_pct", "duels", "Ground duels won", "Ground duels won", PCT, 1, False, "Share of the match's ground duels the team won."),
    ("dribbles", "duels", "Dribbles completed", "Dribbles", PM, 1, False,
     "Successful take-ons per match. (Attempts aren't recorded, so a success rate can't be calculated.)"),
]
KEYS = [m[0] for m in METRICS]
INVERT = np.array([m[6] for m in METRICS])
N_DIM = {d: sum(m[1] == d for m in METRICS) for d, _, _ in DIMS}
WEIGHTS = np.array([1 / N_DIM[m[1]] / len(DIMS) for m in METRICS])
QUALITY = [("ppm", "Points per match", 2), ("gdpm", "Goal difference per match", 2), ("shot_share", "Share of the match's shots", 1)]
# Strength mode: the style metrics at 6/7 of the weight, quality as a seventh dimension.
WEIGHTS_STR = (np.concatenate([WEIGHTS * 6 / 7, np.full(len(QUALITY), 1 / 7 / len(QUALITY))])).round(6)
WEIGHTS = WEIGHTS.round(6)  # published rounded; the pipeline uses exactly what the browser gets


def clean(o):
    """JSON-safe: numpy scalars to Python, NaN to null (a gap, never a number)."""
    if isinstance(o, dict):
        return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    if isinstance(o, float) and math.isnan(o):
        return None
    return o


def write(name, obj):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean(obj), separators=(",", ":"), ensure_ascii=False, allow_nan=False))
    return path.stat().st_size


def q(db, sql, *a):
    return pd.read_sql_query(sql, db, params=a)


def comp_key(start, comp):
    return f"{start}-{str(start + 1)[2:]}-{SHORT[comp]}"


# Results changed after the final whistle, so the official table differs from the scores played.
# Union Berlin 1-1 Bochum (14 Dec 2024) was awarded 2-0 to Bochum after their goalkeeper was hit by a lighter.
AWARDED = {"37885:2024-25-BL": "Union Berlin v Bochum awarded to Bochum", "98181:2024-25-BL": "Union Berlin v Bochum awarded to Bochum"}

DEMO = [("Manchester City", "2017/18"), ("Liverpool", "2019/20"), ("Bayer 04 Leverkusen", "2023/24"), ("Arsenal", "2025/26"),
        ("Napoli", "2022/23"), ("Burnley", "2021/22"), ("Barcelona", "2025/26"), ("Atalanta", "2023/24")]


# ── loading ──────────────────────────────────────────────────────────────────

def load(db):
    ph = ",".join("?" * len(LEAGUES))
    seasons = q(db, f"select season_id, competition_id, year, status from seasons where competition_id in ({ph})", *LEAGUES)
    tables = q(db, f"""select st.season_id, st.team_id, st.team_name, st.position, st.matches_played played, st.wins w, st.draws d,
                       st.losses l, st.goals_for gf, st.goals_against ga, st.points pts
                       from standings st join seasons s on s.season_id = st.season_id where s.competition_id in ({ph})""", *LEAGUES)
    matches = q(db, f"""select id match_id, season_id, competition_id, utc_date, home_team_id, away_team_id, score_home, score_away,
                        score_half_time_home ht_home, score_half_time_away ht_away
                        from matches where competition_id in ({ph}) and stage = 'regular' and score_home is not null""", *LEAGUES)
    members = set(zip(tables.season_id, tables.team_id))
    matches = matches[[(s, h) in members and (s, a) in members for s, h, a in zip(matches.season_id, matches.home_team_id, matches.away_team_id)]]
    cols = {"poss": "overview_ball_possession", "passes": "overview_passes", "acc": "overview_accurate_passes",
            "shots": "overview_total_shots", "box": "shots_shots_inside_box", "bc": "overview_big_chances",
            "fte": "passes_final_third_entries", "tkl": "defending_tackles", "int": "defending_interceptions",
            "clr": "defending_clearances", "aer": "duels_aerial_duels_percentage", "grd": "duels_ground_duels_percentage",
            "drb": "duels_dribbles_percentage", "corners": "overview_corner_kicks", "xg": "overview_expected_goals"}
    halves = {"poss": "overview_ball_possession", "shots": "overview_total_shots", "bc": "overview_big_chances", "xg": "overview_expected_goals"}
    sel = [f"t.{c}_all_{s} {k}_{s}" for k, c in cols.items() for s in ("home", "away")]
    sel += [f"t.{c}_{h}_half_{s} {k}{n}_{s}" for k, c in halves.items() for n, h in ((1, "first"), (2, "second")) for s in ("home", "away")]
    tm = q(db, f"select t.match_id, {', '.join(sel)} from team_match t join matches m on m.id = t.match_id where m.competition_id in ({ph})", *LEAGUES)
    shots = q(db, f"""select s.match_id, s.team_id, s.x, s.y, s.expected_goals xg, s.result, s.is_goal, s.body_part, s.situation,
                      s.is_penalty, s.goal_type, s.minute from shots s join matches m on m.id = s.match_id
                      where m.competition_id in ({ph}) and s.situation != 'shootout'""", *LEAGUES)
    pm = q(db, f"""select p.match_id, p.player_id, p.team_id, p.position, p.minutes_played min, p.passing_total_passes passes,
                   p.passing_total_long_balls long, p.passing_total_crosses crosses, p.shooting_total_shots shots, p.shooting_goals goals,
                   p.passing_key_passes kp, p.duels_won_contest drb, p.defending_tackles tkl, p.defending_interceptions int,
                   p.general_touches touches from player_match p join matches m on m.id = p.match_id
                   where m.competition_id in ({ph}) and {USABLE}""", *LEAGUES)
    people = q(db, "select id player_id, name from players")
    return seasons, tables, matches, tm, shots, pm, people


# ── one row per team per match ───────────────────────────────────────────────

def team_matches(matches, tm, shots, pm, partial):
    m = matches.merge(tm, on="match_id", how="left")
    rows = []
    for side, other in (("home", "away"), ("away", "home")):
        r = pd.DataFrame({"match_id": m.match_id, "season_id": m.season_id, "date": m.utc_date,
                          "team": m[f"{side}_team_id"], "opp": m[f"{other}_team_id"], "home": side == "home",
                          "gf": m[f"score_{side}"], "ga": m[f"score_{other}"],
                          "ht_gf": m[f"ht_{side}"], "ht_ga": m[f"ht_{other}"]})
        for k in ("poss", "passes", "acc", "shots", "box", "bc", "fte", "tkl", "int", "clr", "corners", "xg", "drb",
                  "poss1", "poss2", "shots1", "shots2", "bc1", "bc2", "xg1", "xg2"):
            r[k] = m[f"{k}_{side}"]
        for k in ("shots", "bc", "xg", "poss1", "poss2", "shots1", "shots2", "bc1", "bc2", "xg1", "xg2"):
            r[f"{k}_ag"] = m[f"{k}_{other}"]
        for k in ("aer", "grd"):  # the provider's "percentage" columns hold counts won by each side
            a, b = m[f"{k}_{side}"], m[f"{k}_{other}"]
            r[f"{k}_w"], r[f"{k}_n"] = a, a + b
        rows.append(r)
    t = pd.concat(rows, ignore_index=True)
    t["pts"] = np.select([t.gf > t.ga, t.gf == t.ga], [3, 1], 0)
    # Player sums (not for partial seasons, where most matches have no player stats).
    p = pm[~pm.match_id.isin(matches[matches.season_id.isin(partial)].match_id)]
    ps = p.groupby(["match_id", "team_id"]).agg(p_passes=("passes", "sum"), p_long=("long", "sum"), p_cross=("crosses", "sum")).reset_index()
    t = t.merge(ps.rename(columns={"team_id": "team"}), on=["match_id", "team"], how="left")
    # Shots: non-penalty distance and set pieces, from the shot list.
    s = shots.copy()
    s["dist"] = np.hypot(s.x * PITCH_X / 100, (s.y - 50) * PITCH_Y / 100)
    pen, own = s.is_penalty.astype(bool), s.goal_type.eq("own")
    real = ~own  # own goals are filed under the team that benefited, but aren't its shots
    s["np"] = (real & ~pen).astype(int)
    s["np_dist"] = np.where(real & ~pen, s.dist, 0.0)
    s["sp"] = (real & ~pen & s.situation.isin(SET_PIECE)).astype(int)
    goal = s.is_goal.astype(bool)
    s["np_goal"] = (real & ~pen & goal).astype(int)
    s["sp_goal"] = (s.sp.astype(bool) & goal).astype(int)
    s["g1"] = (goal & (s.minute <= 45)).astype(int)  # first-half stoppage time is recorded as minute 45
    s["g2"] = (goal & (s.minute > 45)).astype(int)
    agg = s.groupby(["match_id", "team_id"]).agg(np_shots=("np", "sum"), np_dist=("np_dist", "sum"), sp_shots=("sp", "sum"),
                                                 np_goals=("np_goal", "sum"), sp_goals=("sp_goal", "sum"),
                                                 s_g1=("g1", "sum"), s_g2=("g2", "sum")).reset_index().rename(columns={"team_id": "team"})
    t = t.merge(agg, on=["match_id", "team"], how="left")
    have = set(s.match_id)
    t["has_shots"] = t.match_id.isin(have)
    for c in ("np_shots", "np_dist", "sp_shots", "np_goals", "sp_goals", "s_g1", "s_g2"):
        t[c] = np.where(t.has_shots, t[c].fillna(0), np.nan)  # a team with no shot in a recorded match had none
    # Goals by half: half-time scores where the provider has them (Premier League), otherwise the
    # shot list, but only for matches whose recorded goals add up to the final score.
    opp = t[["match_id", "team", "s_g1", "s_g2"]].rename(columns={"team": "opp", "s_g1": "o_g1", "s_g2": "o_g2"})
    t = t.merge(opp, on=["match_id", "opp"], how="left")
    shot_ok = t.has_shots & (t.s_g1 + t.s_g2 == t.gf) & (t.o_g1 + t.o_g2 == t.ga)
    ht = t.ht_gf.notna() & t.ht_ga.notna()
    t["gf1"] = np.where(ht, t.ht_gf, np.where(shot_ok, t.s_g1, np.nan))
    t["ga1"] = np.where(ht, t.ht_ga, np.where(shot_ok, t.o_g1, np.nan))
    t["gf2"], t["ga2"] = t.gf - t.gf1, t.ga - t.ga1
    t["half_src"] = np.where(ht, "ht", np.where(shot_ok, "shots", None))
    return t.sort_values(["season_id", "team", "date"]).reset_index(drop=True)


# ── league position after every match ─────────────────────────────────────────

def matchday_tables(matches, tables):
    """Positions from results alone, in date order: points, goal difference, goals scored, then name."""
    pos = {}
    finals = {}
    names = dict(zip(tables.team_id, tables.team_name))
    for sid, part in matches.sort_values(["utc_date", "match_id"]).groupby("season_id"):
        teams = tables[tables.season_id == sid].team_id.tolist()
        st = {t: dict(p=0, w=0, d=0, l=0, gf=0, ga=0, pts=0) for t in teams}
        rank = lambda: sorted(teams, key=lambda t: (-st[t]["pts"], -(st[t]["gf"] - st[t]["ga"]), -st[t]["gf"], names[t]))
        for date, day in part.groupby("utc_date", sort=True):
            for r in day.itertuples():
                for me, them, f, a in ((r.home_team_id, r.away_team_id, r.score_home, r.score_away), (r.away_team_id, r.home_team_id, r.score_away, r.score_home)):
                    x = st[me]
                    x["p"] += 1; x["gf"] += f; x["ga"] += a
                    res = "w" if f > a else "d" if f == a else "l"
                    x[res] += 1; x["pts"] += {"w": 3, "d": 1, "l": 0}[res]
            order = {t: i + 1 for i, t in enumerate(rank())}
            for r in day.itertuples():
                pos[(r.match_id, r.home_team_id)] = order[r.home_team_id]
                pos[(r.match_id, r.away_team_id)] = order[r.away_team_id]
        for t in teams:
            finals[(sid, t)] = dict(st[t])
    return pos, finals


# ── per team-season values ───────────────────────────────────────────────────

def covered(g, col):
    return g[col].notna().sum() >= COVER * len(g)


def season_values(g, start):
    """Every metric for one team-season, or NaN where the source doesn't cover 90% of its matches."""
    v = {}
    mean = lambda c: g[c].mean() if covered(g, c) else np.nan
    v["possession"] = mean("poss")
    v["passes"] = mean("passes")
    ok = g.passes.notna() & g.acc.notna()
    v["pass_pct"] = 100 * g.acc[ok].sum() / g.passes[ok].sum() if ok.sum() >= COVER * len(g) else np.nan
    pp = g.p_passes.notna()
    full_players = pp.sum() >= COVER * len(g)
    v["long_share"] = 100 * g.p_long[pp].sum() / g.p_passes[pp].sum() if full_players else np.nan
    v["cross_share"] = 100 * g.p_cross[pp].sum() / g.p_passes[pp].sum() if full_players else np.nan
    ok = g.fte.notna() & g.passes.notna()
    v["fte_share"] = 100 * g.fte[ok].sum() / g.passes[ok].sum() if ok.sum() >= COVER * len(g) else np.nan
    v["shots"] = mean("shots")
    ok = g.box.notna() & g.shots.notna()
    v["box_share"] = 100 * g.box[ok].sum() / g.shots[ok].sum() if ok.sum() >= COVER * len(g) and g.shots[ok].sum() else np.nan
    v["big_chances"] = mean("bc")
    ok = g.np_shots.notna()
    v["shot_dist"] = g.np_dist[ok].sum() / g.np_shots[ok].sum() if ok.sum() >= COVER * len(g) and g.np_shots[ok].sum() >= 30 else np.nan
    ok = g.bc.notna() & g.shots.notna()
    v["bc_per_shot"] = 100 * g.bc[ok].sum() / g.shots[ok].sum() if ok.sum() >= COVER * len(g) and g.shots[ok].sum() else np.nan
    v["shots_against"] = mean("shots_ag")
    v["bc_against"] = mean("bc_ag")
    adj = 50 / (100 - g.poss).clip(25, 75)  # opponent's share of the ball, as for players
    ok = g.tkl.notna() & g.int.notna() & g.poss.notna()
    v["def_actions"] = ((g.tkl + g.int) * adj)[ok].mean() if ok.sum() >= COVER * len(g) else np.nan
    ok = g.clr.notna() & g.poss.notna()
    v["clearances"] = (g.clr * adj)[ok].mean() if ok.sum() >= COVER * len(g) else np.nan
    for k in ("aer", "grd"):
        ok = g[f"{k}_w"].notna() & (g[f"{k}_n"] > 0)
        v[{"aer": "aerial_pct", "grd": "ground_pct"}[k]] = 100 * g[f"{k}_w"][ok].sum() / g[f"{k}_n"][ok].sum() if ok.sum() >= COVER * len(g) else np.nan
    v["dribbles"] = mean("drb")
    return v


def extras(g, start):
    """Everything shown beside the style metrics: set pieces, xG, luck, halves, record."""
    n = len(g)
    e = dict(played=n)
    ok = g.np_shots.notna()
    shots_full = ok.sum() >= COVER * n
    e["shotCover"] = round(float(ok.sum() / n), 3)
    np_shots, sp_shots = g.np_shots[ok].sum(), g.sp_shots[ok].sum()
    np_goals, sp_goals = g.np_goals[ok].sum(), g.sp_goals[ok].sum()
    e["sp_shot_share"] = 100 * sp_shots / np_shots if shots_full and np_shots >= 50 else np.nan
    e["sp_goal_share"] = 100 * sp_goals / np_goals if shots_full and np_goals >= 10 else np.nan
    e["sp_goals"] = int(sp_goals) if shots_full else None
    e["corners"] = g.corners.mean() if covered(g, "corners") else np.nan
    # Luck sums: goals are counted over exactly the matches the comparison measure covers.
    m = g.xg.notna() & g.xg_ag.notna()
    xg_ok = start >= XG_FROM and m.sum() >= COVER * n
    e["xg"], e["xga"] = (g.xg[m].sum(), g.xg_ag[m].sum()) if xg_ok else (np.nan, np.nan)
    e["xg_gf"], e["xg_ga"], e["xg_n"] = (int(g.gf[m].sum()), int(g.ga[m].sum()), int(m.sum())) if xg_ok else (np.nan, np.nan, np.nan)
    e["gf"], e["ga"] = int(g.gf.sum()), int(g.ga.sum())
    m = g.bc.notna()
    e["bc"], e["bc_gf"], e["bc_n"] = (g.bc[m].sum(), g.gf[m].sum(), int(m.sum())) if m.sum() >= COVER * n else (np.nan, np.nan, np.nan)
    m = g.box.notna()
    e["box"], e["box_gf"] = (g.box[m].sum(), g.gf[m].sum()) if m.sum() >= COVER * n else (np.nan, np.nan)
    e["pts"] = int(g.pts.sum())
    e["ppm"] = g.pts.mean()
    e["gdpm"] = (g.gf - g.ga).mean()
    ok = g.shots.notna() & g.shots_ag.notna()
    e["shot_share"] = 100 * g.shots[ok].sum() / (g.shots[ok].sum() + g.shots_ag[ok].sum()) if ok.sum() >= COVER * n else np.nan
    # Halves: averages per match, and goals where each match's half-time split is known.
    h = {}
    for k, need_xg in (("poss", False), ("shots", False), ("bc", False), ("xg", True)):
        if need_xg and start < XG_FROM:
            continue
        if covered(g, f"{k}1") and covered(g, f"{k}2"):
            h[k] = [g[f"{k}1"].mean(), g[f"{k}2"].mean()] + ([g[f"{k}1_ag"].mean(), g[f"{k}2_ag"].mean()] if k != "poss" else [])
    hk = g.gf1.notna()
    if hk.sum() >= 0.99 * n:
        h["goals"] = [int(g.gf1[hk].sum()), int(g.gf2[hk].sum()), int(g.ga1[hk].sum()), int(g.ga2[hk].sum())]
        h["goalsN"] = int(hk.sum())
        h["src"] = "ht" if (g.half_src[hk] == "ht").all() else "shots"
    e["halves"] = h
    return e


def zscores(df, cols):
    """Standard scores within each league-season, over its teams with the value. Clipped; NaN stays NaN."""
    Z = pd.DataFrame(index=df.index, columns=cols, dtype=float)
    for _, idx in df.groupby("skey").groups.items():
        part = df.loc[idx, cols]
        sd = part.std(ddof=0).replace(0, np.nan)
        Z.loc[idx] = ((part - part.mean()) / sd).clip(-CLIP, CLIP).values
    return Z


def percentiles(df, cols):
    """Share of the league-season's teams with a lower value (ties count half), 0-100."""
    P = pd.DataFrame(index=df.index, columns=cols, dtype=float)
    for _, idx in df.groupby("skey").groups.items():
        for c in cols:
            x = df.loc[idx, c].values.astype(float)
            r = np.sort(x[~np.isnan(x)])
            if not len(r):
                continue
            lo, hi = np.searchsorted(r, x, "left"), np.searchsorted(r, x, "right")
            P.loc[idx, c] = np.where(np.isnan(x), np.nan, 100 * (lo + (hi - lo) / 2) / len(r))
    return P


def city(a, b, w):
    ok = ~(np.isnan(a) | np.isnan(b))
    return (w[ok] * np.abs(a[ok] - b[ok])).sum() / w[ok].sum() if ok.any() else np.inf


def dim_scores(z):
    out = []
    for d, _, _ in DIMS:
        idx = [i for i, m in enumerate(METRICS) if m[1] == d and not np.isnan(z[i])]
        out.append(np.mean([-z[i] if INVERT[i] else z[i] for i in idx]) if idx else np.nan)
    return np.array(out)


def rnd(x, dp=2):
    return None if x is None or (isinstance(x, float) and math.isnan(x)) else round(float(x), dp)


def qz(z):
    return [None if math.isnan(x) else int(round(x * QZ)) for x in z]


# ── build ────────────────────────────────────────────────────────────────────

def main():
    db = sqlite3.connect(DB)
    seasons, tables, matches, tm, shots, pm, people = load(db)
    cov = season_coverage(db)
    partial = {sid for sid, c in cov.items() if c["partial"]}
    smeta = seasons.set_index("season_id")
    T = team_matches(matches, tm, shots, pm, partial)
    pos, finals = matchday_tables(matches, tables)
    T["pos_after"] = [pos.get((m, t)) for m, t in zip(T.match_id, T.team)]

    # ── team-season frame
    recs = []
    tab = tables.set_index(["season_id", "team_id"])
    for (sid, tid), g in T.groupby(["season_id", "team"], sort=False):
        comp = LEAGUES[smeta.competition_id[sid]]
        start = int(label(smeta.year[sid])[:4])
        t = tab.loc[(sid, tid)]
        r = dict(sid=sid, tid=tid, comp=comp, start=start, season=label(smeta.year[sid]), skey=comp_key(start, comp),
                 name=t.team_name, pos=int(t.position), teams=int((tables.season_id == sid).sum()),
                 current=smeta.status[sid] != "complete", partialPlayers=sid in partial,
                 w=int(t.w), d=int(t.d), l=int(t.l), table_pts=int(t.pts), table_gf=int(t.gf), table_ga=int(t.ga), table_played=int(t.played))
        r.update(season_values(g, start))
        r.update(extras(g, start))
        f = finals[(sid, tid)]
        r["deduction"] = f["pts"] - r["table_pts"] if r["table_played"] == f["p"] else 0
        recs.append(r)
    df = pd.DataFrame(recs).sort_values(["start", "comp", "pos"]).reset_index(drop=True)
    df["id"] = df.tid.str[3:] + ":" + df.skey
    df.loc[df.id.isin(AWARDED), "deduction"] = 0  # a changed result, not a deduction
    print(f"{len(df)} team-seasons")

    # League rates used for the pre-xG luck measures.
    lg = df.groupby("skey").agg(lg_bc_gf=("bc_gf", "sum"), lg_bc=("bc", "sum"), lg_box_gf=("box_gf", "sum"), lg_box=("box", "sum"))
    df = df.join(lg, on="skey")

    Z = zscores(df, KEYS)
    df["sp_z"] = zscores(df, ["sp_shot_share"])["sp_shot_share"]
    QZs = zscores(df, [k for k, _, _ in QUALITY])
    df["xg_pm"], df["xga_pm"] = df.xg / df.xg_n, df.xga / df.xg_n
    P = percentiles(df, KEYS + ["sp_shot_share", "sp_goal_share", "corners", "xg_pm", "xga_pm"] + [k for k, _, _ in QUALITY])
    z = np.round(Z.values.astype(float) * QZ) / QZ  # everything below runs on the published, rounded values
    zq = np.round(QZs.values.astype(float) * QZ) / QZ
    zs = np.hstack([z, zq])
    dims = np.array([dim_scores(row) for row in z])
    mapped = ~np.isnan(dims).any(axis=1)
    rankable = (~df.current | (df.played >= RANK_MIN)).values
    print(f"{mapped.sum()} on the style map; not placed: " + ", ".join(sorted({f"{c} {s}" for c, s in df.loc[~mapped, ["comp", "season"]].values})))

    # Average gap between two team-seasons on each metric: the yardstick for scores.
    def gaps(M):
        g = []
        for i in range(M.shape[1]):
            col = M[:, i]
            col = col[~np.isnan(col)]
            g.append(float(np.abs(col[:, None] - col[None, :]).sum() / (len(col) * (len(col) - 1))) if len(col) > 1 else 1.0)
        return np.array(g)
    gap, gap_s = gaps(z), gaps(zs)

    def score(a, b, w, gp):
        ok = ~(np.isnan(a) | np.isnan(b))
        if not ok.any():
            return None
        d = (w[ok] * np.abs(a[ok] - b[ok])).sum() / w[ok].sum()
        base = (w[ok] * gp[ok]).sum() / w[ok].sum()
        return d, 100 * (1 - d / base)

    n = len(df)
    tids = df.tid.values
    pool = np.flatnonzero(mapped)

    def nearest(i, M, w, gp, k=6):
        out = []
        for j in pool:
            if tids[j] == tids[i]:
                continue  # another season of the same club isn't an "equivalent"
            d, s = score(M[i], M[j], w, gp)
            out.append((d, df.id[j], j, s))
        out.sort()
        return [(j, s, d) for d, _, j, s in out[:k]]
    nn_style = {i: nearest(i, z, WEIGHTS, gap) for i in pool}
    nn_str = {i: nearest(i, zs, WEIGHTS_STR, gap_s) for i in pool}

    # Unusualness: average distance to the five closest other clubs' team-seasons.
    unusual = {i: float(np.mean([d for _, _, d in nn_style[i][:5]])) for i in pool}
    order = sorted((i for i in pool if rankable[i]), key=lambda i: -unusual[i])
    unusual_rank = {i: r + 1 for r, i in enumerate(order)}

    # Style change: the same club's previous season, if it was in the same data a year earlier.
    prev = {}
    by = {(t, s): i for i, (t, s) in enumerate(zip(df.tid, df.start))}
    for i in pool:
        j = by.get((tids[i], df.start[i] - 1))
        if j is not None and mapped[j]:
            d, s = score(z[j], z[i], WEIGHTS, gap)
            shift = sorted(((dims[i][k] - dims[j][k], k) for k in range(len(DIMS))), key=lambda t: -abs(t[0]))
            prev[i] = dict(j=j, d=d, score=s, shift=[[DIMS[k][0], round(float(v), 2)] for v, k in shift[:3]])

    # Map: principal components of the six dimension scores, over every mapped team-season.
    X = dims[pool]
    center = X.mean(axis=0)
    U, S, Vt = np.linalg.svd(X - center, full_matrices=False)
    for k in range(2):  # fix the sign: the dimension with the largest loading points right / up
        if Vt[k][np.argmax(np.abs(Vt[k]))] < 0:
            Vt[k] = -Vt[k]
    var = (S ** 2) / (S ** 2).sum()
    xy = (dims - center) @ Vt[:2].T

    # Each end of an axis in words: the dimensions loading most strongly (|loading| > 0.3), at most two.
    MORE = dict(control="more control", direct="more direct", creation="more chances", quality="better chances", defence="tighter defence", duels="stronger in duels")
    LESS = dict(control="less control", direct="less direct", creation="fewer chances", quality="poorer chances", defence="looser defence", duels="weaker in duels")

    def axis_words(load):
        top = [i for i in np.argsort(-np.abs(load)) if abs(load[i]) > 0.3][:2]
        end = lambda sign: ", ".join((MORE if load[i] * sign > 0 else LESS)[DIMS[i][0]] for i in top)
        return dict(hi=end(1).capitalize(), lo=end(-1).capitalize())
    pca = dict(center=[round(float(c), 6) for c in center], loadings=[[round(float(v), 6) for v in Vt[k]] for k in range(2)],
               variance=[round(float(v), 4) for v in var[:2]], axes=[axis_words(Vt[0]), axis_words(Vt[1])])

    # Luck. From 2022/23: goals against provider xG. Before: conversion of big chances against the league's.
    def luck(i):
        r = df.iloc[i]
        out = {}
        if not math.isnan(r.xg):
            out.update(xg=rnd(r.xg, 1), xga=rnd(r.xga, 1), xgGf=int(r.xg_gf), xgGa=int(r.xg_ga), xgN=int(r.xg_n))
        if not math.isnan(r.bc) and r.lg_bc > 0:
            rate = r.lg_bc_gf / r.lg_bc  # the league's goals per big chance
            out.update(bc=int(r.bc), bcGf=int(r.bc_gf), bcN=int(r.bc_n), bcRate=rnd(r.bc_gf / r.bc if r.bc else np.nan, 3), lgBcRate=rnd(rate, 3), bcExp=rnd(r.bc * rate, 1))
        if not math.isnan(r.box) and r.lg_box > 0:
            out.update(box=int(r.box), boxRate=rnd(r.box_gf / r.box if r.box else np.nan, 3), lgBoxRate=rnd(r.lg_box_gf / r.lg_box, 3))
        return out

    rows = []
    for i in range(n):
        r = df.iloc[i]
        rows.append(dict(
            id=r.id, tid=r.tid[3:], name=r["name"], crest=CREST_ALIAS.get(r["name"], r["name"]), league=SHORT[r.comp], season=r.season,
            start=int(r.start), current=bool(r.current), rank=bool(rankable[i]), pos=r.pos, teams=r.teams,
            p=int(r.table_played), pData=int(r.played), w=r.w, d=r.d, l=r.l, gf=r.gf, ga=r.ga, pts=r.table_pts, ded=int(r.deduction), awarded=AWARDED.get(r.id),
            ppm=rnd(r.ppm, 2), gdpm=rnd(r.gdpm, 2), shotShare=rnd(r.shot_share, 1),
            xgd=rnd((r.xg - r.xga) / r.xg_n, 2) if not math.isnan(r.xg) else None,
            z=qz(z[i]), q=qz(zq[i]), sp=None if math.isnan(df.sp_z[i]) else int(round(df.sp_z[i] * QZ)),
            spShare=rnd(r.sp_shot_share, 1), dims=[None if math.isnan(v) else round(float(v), 3) for v in dims[i]],
            xy=[round(float(v), 3) for v in xy[i]] if mapped[i] else None,
            nn=[[int(j), round(float(s))] for j, s, _ in nn_style.get(i, [])],
            nns=[[int(j), round(float(s))] for j, s, _ in nn_str.get(i, [])],
            unusual=round(unusual[i], 4) if i in unusual else None, unusualRank=unusual_rank.get(i),
            change=dict(prev=int(prev[i]["j"]), score=round(float(prev[i]["score"])), shift=prev[i]["shift"]) if i in prev else None,
            luck=luck(i), halves={k: ([rnd(x, 2) for x in v] if isinstance(v, list) and k != "goals" else v) for k, v in r.halves.items()},
            shotCover=r.shotCover,
        ))

    # ── the seven questions, answered from the data
    def top(items, k=10):
        return [dict(i=int(i), v=rnd(v, 2), **extra) for v, i, extra in sorted(items, key=lambda t: -t[0])[:k]]
    # Completed seasons only: a part-season's per-match averages swing too much to rank fairly
    # against full ones (the current season's top spots would be ten-match flukes).
    complete = lambda i: not rows[i]["current"]
    R = [i for i in pool if complete(i)]
    xg_era = [i for i in range(n) if complete(i) and rows[i]["luck"].get("xg") is not None]
    bc_era = [i for i in range(n) if complete(i) and rows[i]["luck"].get("bcExp") is not None]
    bottom = [i for i in R if df.pos[i] > df.teams[i] - 3]
    top4 = [j for j in pool if complete(j) and df.pos[j] <= 4]

    def like_top4(i):
        best = max(((score(z[i], z[j], WEIGHTS, gap)[1], j) for j in top4 if tids[j] != tids[i]), default=None)
        return best
    rel = []
    for i in bottom:
        s, j = like_top4(i)
        rel.append((s, i, dict(match=int(j))))
    second = [((r_["halves"]["goals"][1] - r_["halves"]["goals"][3] - r_["halves"]["goals"][0] + r_["halves"]["goals"][2]) / r_["halves"]["goalsN"], i, {})
              for i, r_ in enumerate(rows) if complete(i) and "goals" in r_["halves"]]
    questions = [
        dict(key="unusual", title="Which teams were the most unusual?",
             blurb="The team-seasons furthest from any other club's: the average gap to their five closest matches.",
             unit="gap", items=top([(unusual[i], i, {}) for i in R], 20)),
        dict(key="wasteful", title="Who created the most and scored the least?",
             blurb="Goals short of what their chances suggested, per match.",
             variants=[dict(key="xg", label="Against xG (2022/23 on)", unit="goals below xG per match",
                            items=top([((df.xg[i] - df.xg_gf[i]) / df.xg_n[i], i, {}) for i in xg_era])),
                       dict(key="bc", label="Against big chances (all seasons)", unit="goals below the league's big-chance conversion, per match",
                            items=top([((rows[i]["luck"]["bcExp"] - df.bc_gf[i]) / df.bc_n[i], i, {}) for i in bc_era]))]),
        dict(key="direct", title="Which teams were the most direct?",
             blurb="Highest directness score: long balls, crosses and final-third entries for every 100 passes, against their league.",
             unit="directness", items=top([(dims[i][1], i, {}) for i in R])),
        dict(key="setpieces", title="Which teams relied most on set pieces?",
             blurb="Highest share of non-penalty shots from corners, free kicks, throw-ins and other set plays.",
             unit="% of shots", items=top([(df.sp_shot_share[i], i, {}) for i in range(n) if complete(i) and not math.isnan(df.sp_shot_share[i])])),
        dict(key="change", title="Which teams changed most between seasons?",
             blurb="The biggest style gap between a club's season and the one before it.",
             unit="gap", items=top([(prev[i]["d"], i, dict(prev=int(prev[i]["j"]))) for i in prev if complete(i)])),
        dict(key="second", title="Which teams finished matches strongest?",
             blurb="Second-half goal difference minus first-half goal difference, per match.",
             unit="goals per match", items=top(second)),
        dict(key="relegated", title="Which bottom-three sides played like a top-four team?",
             blurb="Teams that finished in the bottom three, ranked by how closely their style matched any club's top-four season.",
             unit="match score", items=top(rel)),
    ]

    seasons_meta = []
    for skey, part in df.groupby("skey"):
        r = part.iloc[0]
        seasons_meta.append(dict(key=skey, comp=r.comp, league=SHORT[r.comp], season=r.season, start=int(r.start), current=bool(r.current),
                                 teams=len(part), mapped=int(mapped[part.index].sum()), xg=bool(part.xg.notna().all()),
                                 partialPlayers=bool(r.partialPlayers), shots=bool((part.shotCover >= COVER).all()),
                                 halves=sorted({h.get("src") for h in part.halves if h.get("src")})))
    # ── checks against independent sources in the archive (asserted here, reported for the tests)
    pl = T[T.ht_gf.notna() & T.has_shots & (T.s_g1 + T.s_g2 == T.gf) & (T.o_g1 + T.o_g2 == T.ga)]
    halves_ok = int(((pl.s_g1 == pl.ht_gf) & (pl.o_g1 == pl.ht_ga)).sum())
    assert halves_ok == len(pl), f"goals by half from shots disagree with half-time scores in {len(pl) - halves_ok} rows"
    done = df[~df.current]
    # A few fixtures are absent from the archive (e.g. Bochum v Gladbach 2021/22, abandoned and awarded):
    # those team-seasons can't reproduce the table and are reported rather than compared.
    table_bad, short = [], []
    for r in done.itertuples():
        f = finals[(r.sid, r.tid)]
        if f["p"] < r.table_played:
            short.append([r.id, r.table_played - f["p"]])
        elif (f["w"], f["d"], f["l"], f["gf"], f["ga"]) != (r.w, r.d, r.l, r.table_gf, r.table_ga) and r.id not in AWARDED:
            table_bad.append(r.id)
    assert not table_bad, f"results don't reproduce the league table for {table_bad}"
    validation = dict(halvesChecked=len(pl), halvesAgree=halves_ok, tablesChecked=len(done) - len(short), tablesAgree=len(done) - len(short) - len(table_bad),
                      missingMatches=short, awarded=sorted(AWARDED),
                      deductions=[[r.id, int(r.deduction)] for r in done.itertuples() if r.deduction],
                      partialPlayers=sorted({r.skey for r in df.itertuples() if r.partialPlayers}),
                      shootoutsInSource=int(q(db, "select count(*) n from shots s join matches m on m.id = s.match_id where m.competition_id in ({}) and s.situation = 'shootout'".format(",".join("?" * len(LEAGUES))), *LEAGUES).n[0]))
    print("validation", validation)

    meta = dict(
        validation=validation, qz=QZ, clip=CLIP, rankMin=RANK_MIN, xgFrom=XG_FROM, cover=COVER,
        dims=[dict(key=k, label=l_, blurb=b) for k, l_, b in DIMS],
        metrics=[dict(key=k, dim=d, label=l_, short=s, unit=u, dp=dp, invert=bool(inv), definition=df_, gap=round(float(gap[i]), 4),
                      weight=round(float(WEIGHTS[i]), 6)) for i, (k, d, l_, s, u, dp, inv, df_) in enumerate(METRICS)],
        quality=[dict(key=k, label=l_, dp=dp, gap=round(float(gap_s[len(KEYS) + i]), 4)) for i, (k, l_, dp) in enumerate(QUALITY)],
        weightsStrength=[round(float(w), 6) for w in WEIGHTS_STR], pca=pca, seasons=sorted(seasons_meta, key=lambda s: (-s["start"], s["comp"])),
        counts=dict(teamSeasons=n, mapped=int(mapped.sum()), clubs=int(df.tid.nunique()), matches=int(T.match_id.nunique())),
        columns=["id", "tid", "name", "crest", "league", "season", "..."],
    )
    print(f"teams/index.json: {write('teams/index.json', dict(meta=meta, rows=rows, questions=questions)) / 1e3:.0f} KB")

    # Small files for pages that don't need the whole index: global search and the homepage demo.
    clubs = []
    for tid, part in df.groupby("tid"):
        last = part.sort_values("start").iloc[-1]
        clubs.append(dict(id=tid[3:], name=last["name"], crest=CREST_ALIAS.get(last["name"], last["name"]), league=SHORT[last.comp],
                          seasons=len(part), first=part.season.min(), last=last.season, key=last.skey))
    write("teams/clubs.json", sorted(clubs, key=lambda c: c["name"]))
    card = lambda i: dict(id=rows[i]["id"], tid=rows[i]["tid"], name=rows[i]["name"], crest=rows[i]["crest"], league=rows[i]["league"],
                          season=rows[i]["season"], pos=rows[i]["pos"], ppm=rows[i]["ppm"], dims=rows[i]["dims"])
    demo = []
    for name, season in DEMO:
        hit = [i for i, r_ in enumerate(rows) if r_["name"] == name and r_["season"] == season and r_["nn"]]
        if hit:
            i = hit[0]
            j, sc = rows[i]["nn"][0]
            demo.append(dict(a=card(i), b=card(j), score=sc))
    write("teams/demo.json", dict(dims=meta["dims"], pairs=demo))
    print(f"demo pairs: {len(demo)}")

    # ── one file per club
    P_cols = list(P.columns)
    in_index = player_ids()
    names = dict(zip(people.player_id, people.name))
    pm2 = pm[~pm.match_id.isin(matches[matches.season_id.isin(partial)].match_id)].merge(matches[["match_id", "season_id"]], on="match_id")
    sq = pm2.groupby(["season_id", "team_id", "player_id"]).agg(
        min=("min", "sum"), apps=("match_id", "nunique"), shots=("shots", "sum"), goals=("goals", "sum"), kp=("kp", "sum"),
        drb=("drb", "sum"), ti=("tkl", "sum"), int_=("int", "sum"), touches=("touches", "sum"),
        pos=("position", lambda s: s.mode().iat[0])).reset_index()
    sq["ti"] = sq.ti + sq.int_
    total = 0
    for tid, part in df.groupby("tid"):
        out = []
        for i in part.sort_values("start").index:
            r = df.loc[i]
            g = T[(T.season_id == r.sid) & (T.team == r.tid)]
            series = [[d[:10], o[3:], int(h), int(f), int(a), p_, rnd(po, 0), rnd(s_, 0), rnd(sa, 0),
                       rnd(x, 2) if r.start >= XG_FROM else None, rnd(xa, 2) if r.start >= XG_FROM else None]
                      for d, o, h, f, a, p_, po, s_, sa, x, xa in zip(g.date, g.opp, g.home, g.gf, g.ga, g.pos_after, g.poss, g.shots, g.shots_ag, g.xg, g.xg_ag)]
            squad = None
            if not r.partialPlayers:
                s = sq[(sq.season_id == r.sid) & (sq.team_id == r.tid)].sort_values("min", ascending=False)
                squad = [[p[3:], names.get(p, "?"), ps, int(mi), int(ap), int(sh), int(go), int(k), int(dr), int(t_), int(to), int(p[3:] in in_index)]
                         for p, ps, mi, ap, sh, go, k, dr, t_, to in zip(s.player_id, s.pos, s["min"], s.apps, s.shots, s.goals, s.kp, s.drb, s.ti, s.touches)]
            out.append(dict(id=r.id, key=r.skey, season=r.season, league=SHORT[r.comp],
                            v=[rnd(r[k], 3) for k in KEYS], pct=[rnd(P.at[i, k], 0) for k in KEYS],
                            extra=dict(spShot=rnd(r.sp_shot_share, 1), spGoal=rnd(r.sp_goal_share, 1), spGoals=r.sp_goals, corners=rnd(r.corners, 2),
                                       pct={k: rnd(P.at[i, k], 0) for k in P_cols if k not in KEYS}),
                            series=series, squad=squad))
        opp_names = {}
        for s_ in out:
            for m_ in s_["series"]:
                opp_names[m_[1]] = None
        lookup = dict(zip(tables.team_id.str[3:], tables.team_name))
        total += write(f"teams/{tid[3:]}.json", dict(id=tid[3:], name=part.name.iat[-1], crest=CREST_ALIAS.get(part.name.iat[-1], part.name.iat[-1]),
                                                     seasons=out, opponents={k: lookup.get(k, k) for k in opp_names},
                                                     columns=dict(series=["date", "opp", "home", "gf", "ga", "pos", "poss", "shots", "shotsAg", "xg", "xga"],
                                                                  squad=["pid", "name", "pos", "min", "apps", "shots", "goals", "keyPasses", "dribbles", "tklInt", "touches", "profile"])))
    print(f"club files: {df.tid.nunique()}, {total / 1e6:.1f} MB")

    # ── shots, one file per league-season, each shot once
    sh = shots[~shots.goal_type.eq("own")].merge(matches[["match_id", "season_id", "home_team_id", "away_team_id"]], on="match_id")
    sh["opp"] = np.where(sh.team_id == sh.home_team_id, sh.away_team_id, sh.home_team_id)
    total = 0
    for skey, part in df.groupby("skey"):
        if (part.shotCover < COVER).any():
            continue  # partial shot lists (Premier League 2014/15) aren't published as season maps
        sid = part.sid.iat[0]
        start = int(part.start.iat[0])
        s = sh[sh.season_id == sid]
        # Compact: [x, y, xG or null, result + body part + situation codes, minute, opponent's index in `teams`].
        teams = sorted(t[3:] for t in part.tid)
        at = {t: k for k, t in enumerate(teams)}
        by_team = {}
        for t, g in s.groupby("team_id"):
            by_team[t[3:]] = [[int(round(a.x)), int(round(a.y)), rnd(a.xg, 2) if start >= XG_FROM else None,
                               RESULT.get(a.result, "m") + BODY.get(a.body_part, "O") + SITU.get(a.situation, "O"), int(a.minute), at[a.opp[3:]]]
                              for a in g.itertuples()]
        total += write(f"teams/shots/{skey}.json", dict(teams=teams, shots=by_team))
    print(f"shot files: {total / 1e6:.1f} MB")

    (OUT / "crests.json").write_text(json.dumps(CREST_ALIAS, ensure_ascii=False, indent=1))
    fixture(df, z, zs, pool, gap, gap_s, nn_style, nn_str)


def player_ids():
    """Players with a profile page (a season in the Scout Lab index)."""
    rows = json.loads((OUT / "index.json").read_text())["rows"]
    return {r[0].split(":")[0] for r in rows}


def fixture(df, z, zs, pool, gap, gap_s, nn_style, nn_str):
    """Plain numpy answers for test/scoutlab-teams.test.js to check the browser engine against."""
    out = []
    for name, season in (("Manchester City", "2017/18"), ("Liverpool", "2019/20"), ("Bayer 04 Leverkusen", "2023/24"), ("Atalanta", "2022/23")):
        hit = df[(df["name"] == name) & (df.season == season)]
        if not len(hit):
            continue
        i = hit.index[0]
        out.append(dict(query=df.id[i], style=[[df.id[j], round(float(d), 6)] for j, _, d in nn_style[i]],
                        strength=[[df.id[j], round(float(d), 6)] for j, _, d in nn_str[i]]))
    (ROOT / "test/fixtures/scoutlab-teams.json").write_text(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()

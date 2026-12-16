"""Wyscout events -> player-match counts. Pure functions, no I/O.

Coordinates arrive as percentages from the acting team's point of view (x=100 is
the opponent's goal line). They are converted to metres on a 105 x 68 pitch.
"""
import numpy as np
import pandas as pd

L, W = 105.0, 68.0
GOAL, OWN_GOAL, ASSIST, KEYPASS = 101, 102, 301, 302
INTERCEPTION, ACCURATE, WON, LOST, THROUGH, COUNTER, HEAD = 1401, 1801, 703, 701, 901, 1901, 403
TAKEON = {501, 502, 503, 504}
DEAD = {"Throw in", "Goal kick", "Corner", "Free Kick", "Free kick cross"}
OFF_BALL = {"Ground defending duel", "Foul", "Offside", "Interruption", "Save attempt",
            "Goalkeeper leaving line", ""}


def flatten(events):
    """Raw event dicts -> DataFrame in match order, metres, boolean tags."""
    rows = []
    for e in events:
        t = {x["id"] for x in e["tags"]}
        p = e["positions"]
        a = p[0] if p else {"x": np.nan, "y": np.nan}
        b = p[1] if len(p) > 1 else a
        rows.append((
            e["matchId"], e["matchPeriod"], e["eventSec"], e["id"], e["teamId"], e["playerId"],
            e["eventName"], e["subEventName"], a["x"], a["y"], b["x"], b["y"],
            GOAL in t, OWN_GOAL in t, ACCURATE in t, WON in t, LOST in t, INTERCEPTION in t,
            THROUGH in t, bool(t & TAKEON), HEAD in t, COUNTER in t, KEYPASS in t or ASSIST in t, ASSIST in t,
        ))
    df = pd.DataFrame(rows, columns=[
        "match", "period", "sec", "id", "team", "player", "type", "sub", "x", "y", "ex", "ey",
        "goal", "own_goal", "acc", "won", "lost", "interception", "through", "takeon", "head",
        "counter", "keypass", "assist"])
    for c in ("x", "ex"):
        df[c] = df[c] * L / 100
    for c in ("y", "ey"):
        df[c] = df[c] * W / 100
    df["minute"] = df.sec / 60 + df.period.map({"1H": 0, "2H": 45}).fillna(90)
    # Stoppage time belongs to its own half; matches count as 90 minutes, as in official stats.
    df.loc[(df.period == "1H") & (df.minute > 45), "minute"] = 45
    df.loc[df.minute > 90, "minute"] = 90
    df["is_shot"] = (df.type == "Shot") | (df["sub"] == "Free kick shot")
    df["is_pass"] = df.type == "Pass"
    df["on_ball"] = ~(df.type.isin(OFF_BALL) | df["sub"].isin(OFF_BALL)) & (df["sub"] != "Reflexes")
    return df.sort_values(["match", "period", "sec", "id"], kind="stable").reset_index(drop=True)


def goal_dist(x, y):
    return np.hypot(L - x, W / 2 - y)


def in_box(x, y):
    return (x >= L - 16.5) & (np.abs(y - W / 2) <= 20.16)


def shot_features(d):
    dist = goal_dist(d.x, d.y).clip(lower=0.5)
    dx = (L - d.x).clip(lower=0.1)
    dy = (d.y - W / 2).abs()
    angle = np.arctan2(7.32 * dx, dx ** 2 + dy ** 2 - 3.66 ** 2)
    angle = angle.where(angle >= 0, angle + np.pi)
    fk = (d["sub"] == "Free kick shot").astype(float)
    head = d["head"].astype(float)
    return np.column_stack([dist, np.log(dist), angle, head, head * dist, fk, fk * dist,
                            d.counter.astype(float)])


def is_progressive(x, y, ex, ey):
    """Wyscout's published progressive-pass rule."""
    gain = goal_dist(x, y) - goal_dist(ex, ey)
    own_s, own_e = x < L / 2, ex < L / 2
    need = np.where(own_s & own_e, 30.0, np.where(own_s != own_e, 15.0, 10.0))
    return gain >= need


def infer_carries(df, min_dist=5.0, max_dist=70.0, max_sec=10.0):
    """No carry event exists, so rebuild them. A spell is a run of consecutive actions by
    one player (dribbles and touches included, the beaten defender's duel ignored). The
    carry goes from where the ball reached the player to where the spell ended."""
    s = df[(df["sub"] != "Ground defending duel") & (df.type != "Interruption")].reset_index(drop=True)
    p = s.shift(1)
    cont = (s.match == p.match) & (s.period == p.period) & (s.team == p.team) & (s.player == p.player) & (
        s.sec - p.sec <= max_sec) & (p.is_pass == False) & (p.is_shot == False) & (p["sub"] != "Clearance")  # noqa: E712 (shift leaves NaN in the first row)
    spell = (~cont).cumsum()
    first, last = s.groupby(spell).head(1).reset_index(drop=True), s.groupby(spell).tail(1).reset_index(drop=True)
    prev = p.loc[(~cont).values].reset_index(drop=True)
    received = (prev.match == first.match) & (prev.period == first.period) & (prev.team == first.team) & (
        first.sec - prev.sec <= max_sec) & ((prev.is_pass | prev["sub"].isin(DEAD)) & (prev.acc == True))  # noqa: E712
    run = last["sub"] == "Acceleration"
    c = pd.DataFrame({
        "match": first.match, "player": first.player, "team": first.team,
        "x": first.x.where(~received, prev.ex).astype(float), "y": first.y.where(~received, prev.ey).astype(float),
        "ex": last.x.where(~run, last.ex), "ey": last.y.where(~run, last.ey)})
    live = first.on_ball & ~first["sub"].isin(DEAD | {"Air duel", "Head pass", "Penalty", "Free kick shot", "Clearance"})
    d = np.hypot(c.ex - c.x, c.ey - c.y)
    return c[live & (c.player != 0) & (d >= min_dist) & (d <= max_dist)].reset_index(drop=True)


def shot_assists(df):
    """For each non-penalty shot: the team-mate whose completed pass led straight to it
    (the shooter may take touches or beat a man first). Returns shot row -> pass row."""
    out = {}
    sub = df["sub"].values
    team, player, match, period = df.team.values, df.player.values, df.match.values, df.period.values
    is_pass, acc, sec = df.is_pass.values, df.acc.values, df.sec.values
    for i in np.flatnonzero(df.is_shot.values & (sub != "Free kick shot")):
        j = i - 1
        while j >= 0 and match[j] == match[i] and period[j] == period[i] and sec[i] - sec[j] <= 10:
            if sub[j] == "Ground defending duel" or (sub[j] == "Air duel" and team[j] != team[i]):
                j -= 1
                continue
            if team[j] != team[i]:
                break
            if player[j] == player[i]:
                if is_pass[j] or sub[j] == "Shot":
                    break
                j -= 1
                continue
            if is_pass[j] or sub[j] in DEAD:
                out[i] = j
            break
    return out


def fit_xt(moves, shots, nx=16, ny=12, iters=40):
    """Expected threat (Karun Singh's formulation), solved by value iteration.
    `moves` needs x,y,ex,ey,ok; `shots` needs x,y,goal."""
    def cell(x, y):
        cx = np.clip((np.asarray(x) / L * nx).astype(int), 0, nx - 1)
        cy = np.clip((np.asarray(y) / W * ny).astype(int), 0, ny - 1)
        return cx * ny + cy
    N = nx * ny
    s, e = cell(moves.x, moves.y), cell(moves.ex, moves.ey)
    ok = moves.ok.values.astype(bool)
    n_move = np.bincount(s, minlength=N).astype(float)
    sc = cell(shots.x, shots.y)
    n_shot = np.bincount(sc, minlength=N).astype(float)
    goals = np.bincount(sc, weights=shots.goal.astype(float), minlength=N)
    total = np.maximum(n_move + n_shot, 1)
    T = np.zeros((N, N))
    np.add.at(T, (s[ok], e[ok]), 1)
    T /= np.maximum(n_move, 1)[:, None]
    p_goal = (goals + 0.02) / (n_shot + 1)  # light smoothing for cells with almost no shots
    xt = np.zeros(N)
    with np.errstate(all="ignore"):  # numpy 2.0 + Accelerate raises spurious matmul warnings
        for _ in range(iters):
            xt = n_shot / total * p_goal + n_move / total * (T @ xt)
    assert np.isfinite(xt).all()
    return xt, cell


def appearances(matches):
    """Player-match minutes from line-ups, substitutions and red cards."""
    rows = []
    for m in matches:
        sides = list(m["teamsData"].values())
        for side in sides:
            f = side["formation"]
            opp = next(s["teamId"] for s in sides if s["teamId"] != side["teamId"])
            subs = f["substitutions"] if isinstance(f["substitutions"], list) else []
            on = {p["playerId"]: 0 for p in f["lineup"]}
            off = {}
            red = {}
            for p in f["lineup"] + f["bench"]:
                r = p.get("redCards")
                if r not in (None, "0", "null", 0):
                    red[p["playerId"]] = min(int(r), 90)
            for s in subs:
                # A stoppage-time sub still played: count at least one minute.
                minute = min(int(s["minute"]), 89)
                on[s["playerIn"]] = minute
                off[s["playerOut"]] = min(int(s["minute"]), 90)
            for pid, start in on.items():
                if not pid:
                    continue
                end = min(off.get(pid, 90), red.get(pid, 90))
                rows.append((m["wyId"], side["teamId"], opp, pid, start, max(end, start + 1), start == 0))
    return pd.DataFrame(rows, columns=["match", "team", "opp", "player", "on", "off", "started"]).assign(
        minutes=lambda d: d.off - d.on)

"""Unit tests for the event transforms and metric maths. Run by scripts/scout-lab/build.sh."""
import numpy as np
import pandas as pd
import pytest

import events as E
from build_dataset import decode, norm, to_metrics
from build_models import WEIGHTS, city_block, cosine
from metrics import DIMENSIONS, KEYS, METRICS, TAGS


def ev(i, player, team, sub, start, end=None, tags=(), type_="Pass", sec=None, period="1H"):
    pos = [dict(x=start[0], y=start[1])] + ([dict(x=end[0], y=end[1])] if end else [])
    return dict(matchId=1, matchPeriod=period, eventSec=float(i if sec is None else sec), id=i, teamId=team, playerId=player,
                eventName=type_, subEventName=sub, positions=pos, tags=[dict(id=t) for t in tags])


def test_coordinates_become_metres_and_stoppage_time_is_capped():
    df = E.flatten([ev(1, 7, 1, "Simple pass", (50, 50), (100, 100), [1801], sec=47 * 60)])
    assert (df.x[0], df.y[0], df.ex[0], df.ey[0]) == (52.5, 34, 105, 68)
    assert df.minute[0] == 45


def test_progressive_rule_by_half():
    y = np.array([34.0])
    own = lambda a, b: bool(E.is_progressive(np.array([a]), y, np.array([b]), y)[0])
    assert own(10, 41) and not own(10, 35)      # 30 m needed inside own half
    assert own(45, 61) and not own(45, 58)      # 15 m across halfway
    assert own(60, 71) and not own(60, 68)      # 10 m in the opponent's half


def test_shot_assist_survives_touches_but_not_a_turnover():
    chance = [ev(1, 7, 1, "Smart pass", (60, 50), (85, 50), [1801]),
              ev(2, 9, 1, "Touch", (85, 50), (88, 50), type_="Others on the ball"),
              ev(3, 9, 1, "Shot", (88, 50), (100, 50), [101], "Shot")]
    assert E.shot_assists(E.flatten(chance)) == {2: 0}
    lost = [chance[0], ev(2, 4, 2, "Simple pass", (15, 50), (20, 50), [1801]), chance[2]]
    assert E.shot_assists(E.flatten(lost)) == {}


def test_carry_is_rebuilt_across_a_beaten_defender():
    df = E.flatten([ev(1, 7, 1, "Simple pass", (30, 50), (40, 50), [1801]),
                    ev(2, 9, 1, "Ground attacking duel", (50, 50), (52, 50), [503, 1801], "Duel"),
                    ev(3, 4, 2, "Ground defending duel", (50, 50), (48, 50), [701], "Duel"),
                    ev(4, 9, 1, "Simple pass", (70, 50), (80, 50), [1801])])
    c = E.infer_carries(df)
    mine = c[c.player == 9]
    assert len(mine) == 1
    assert mine.x.iloc[0] == pytest.approx(42) and mine.ex.iloc[0] == pytest.approx(73.5)


def test_minutes_from_subs_and_red_cards():
    p = lambda i, red="0": dict(playerId=i, redCards=red)
    side = lambda t, lineup, bench, subs: dict(teamId=t, formation=dict(lineup=lineup, bench=bench, substitutions=subs))
    m = dict(wyId=1, teamsData=dict(a=side(1, [p(1), p(2, "30")], [p(3)], [dict(playerIn=3, playerOut=1, minute=60)]),
                                    b=side(2, [p(4)], [], "null")))
    got = E.appearances([m]).set_index("player").minutes.to_dict()
    assert got == {1: 60, 2: 30, 3: 30, 4: 90}


def test_small_samples_are_missing_not_zero():
    need = {"minutes": 900, "opp_touches": 6000, "team_touches": 7000, "passes": 50, "passes_n": 60, "shots": 3, "shots_n": 3,
            "npxg": 0.4, "def_duels": 5, "def_duels_n": 5, "def_duels_ok": 2, "aerials": 4, "aerials_n": 4, "aerials_w": 2,
            "touches": 400, "x_sum": 24000, "w_sum": 6000, "pass_len_sum": 800, "fwd": 20}
    g = pd.DataFrame([{**{k: 0 for k in ("xa", "chances", "box_passes", "crosses", "smart_passes", "prog_passes", "prog_carries",
                                         "takeons", "xt", "box_touches", "interceptions", "clearances")}, **need}])
    r = to_metrics(g, opp_rate=600).iloc[0]
    assert np.isnan(r.xg_shot) and np.isnan(r.aerial_pct) and np.isnan(r.duel_pct) and np.isnan(r.pass_pct)
    assert r.crosses == 0 and r.shots == pytest.approx(0.3)


def test_distance_handles_missing_and_is_bounded():
    a, b = np.ones(len(KEYS)), np.ones(len(KEYS))
    b[3] = np.nan
    assert city_block(a, b) == 0 and cosine(a, b) == pytest.approx(1)
    assert WEIGHTS.sum() == pytest.approx(1)


def test_catalogue_is_complete():
    assert len(set(KEYS)) == len(KEYS) and set(TAGS) == set(KEYS)
    assert {m["dim"] for m in METRICS} == {d[0] for d in DIMENSIONS}


def test_names():
    assert decode(r"Mesut Özil") == "Mesut Özil"
    assert norm("Højbjerg") == "hojbjerg" and norm("Özil") == "ozil"

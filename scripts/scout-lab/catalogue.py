"""Scout Lab's statistic catalogue: the one definition of every number the site shows.

Shipped to the frontend verbatim, so what the site says a number means is what the code
computes. A rate needs a minimum sample (`min_n` of `n`); below it the value is missing
(None), never zero.
"""

DIMENSIONS = [
    ("shooting", "Shooting", "Getting shots away, and from where"),
    ("creating", "Creating", "Setting up chances for team-mates"),
    ("passing", "Passing", "How much they pass, and how safely or directly"),
    ("carrying", "On the ball", "Dribbling, drawing fouls and keeping the ball"),
    ("defending", "Defending", "Winning the ball back and clearing danger"),
    ("duels", "Duels", "Physical contests, in the air and on the ground"),
]

P90, PCT = "per 90", "%"


def m(key, dim, label, short, unit, definition, hi, lo, tags, dp=2, n=None, min_n=None, invert=False):
    return dict(key=key, dim=dim, label=label, short=short, unit=unit, definition=definition,
                hi=hi, lo=lo, tags=tags, dp=dp, n=n, min_n=min_n, invert=invert)


METRICS = [
    m("shots", "shooting", "Shots", "Shots", P90, "Every shot attempted, including blocked ones and penalties.",
      "shoot a lot", "rarely shoot", ["shot-takers", "players who rarely shoot"]),
    m("goals", "shooting", "Goals", "Goals", P90, "Goals scored, penalties included. Own goals are not counted.",
      "score often", "seldom score", ["prolific scorers", "non-scorers"]),
    m("on_target", "shooting", "Shots on target", "On target", PCT, "Share of their shots that were on target (blocked shots count as not on target).",
      "hit the target", "miss the target", ["accurate shooters", "wayward shooters"], dp=0, n="shots_n", min_n=10),
    m("shot_dist", "shooting", "Shot distance", "Shot distance", "m", "Average distance from goal of their shots, penalties left out. Lower means closer in.",
      "shoot from distance", "shoot from close range", ["long-range shooters", "close-range finishers"], dp=1, n="shots_np", min_n=10),
    m("key_passes", "creating", "Key passes", "Key passes", P90, "Passes that led straight to a team-mate's shot.",
      "set up lots of shots", "rarely set up a shot", ["chance creators", "players who rarely create"]),
    m("assists", "creating", "Assists", "Assists", P90, "Passes that led straight to a goal.",
      "rack up assists", "rarely assist", ["assist makers", "rare assisters"]),
    m("big_chances", "creating", "Big chances created", "Big chances", P90, "Chances set up that a player would usually be expected to score.",
      "create clear-cut chances", "create few clear chances", ["clear-chance makers", "low-threat creators"]),
    m("crosses", "creating", "Crosses", "Crosses", P90, "Crosses attempted, from open play and set pieces.",
      "cross a lot", "hardly ever cross", ["crossers", "non-crossers"]),
    m("passes", "passing", "Passes", "Passes", P90, "Passes attempted.",
      "pass a lot", "pass little", ["high-volume passers", "low-volume passers"], dp=1),
    m("pass_pct", "passing", "Pass completion", "Pass %", PCT, "Share of passes that reached a team-mate.",
      "rarely give the ball away", "take risks with passes", ["safe passers", "risky passers"], dp=0, n="passes_n", min_n=100),
    m("long_balls", "passing", "Long balls", "Long balls", P90, "Long passes attempted.",
      "play long balls", "keep passes short", ["long-ball players", "short passers"]),
    m("long_pct", "passing", "Long-ball completion", "Long %", PCT, "Share of long passes that reached a team-mate.",
      "find team-mates from long range", "struggle with long passes", ["accurate long passers", "inaccurate long passers"], dp=0, n="long_n", min_n=30),
    m("dribbles", "carrying", "Dribbles completed", "Dribbles", P90, "Times they beat an opponent while running with the ball.",
      "beat players", "rarely dribble", ["dribblers", "non-dribblers"]),
    m("touches", "carrying", "Touches", "Touches", P90, "Every time they touched the ball.",
      "see lots of the ball", "see little of the ball", ["constant ball-players", "players on the fringes"], dp=1),
    m("dispossessed", "carrying", "Dispossessed", "Dispossessed", P90, "Times an opponent took the ball off them.",
      "lose the ball in tackles often", "are rarely caught on the ball", ["risk-taking carriers", "secure carriers"], invert=True),
    m("fouled", "carrying", "Fouls won", "Fouled", P90, "Times they were fouled.",
      "draw lots of fouls", "rarely get fouled", ["foul magnets", "rarely fouled players"]),
    m("tackles", "defending", "Tackles", "Tackles", P90, "Tackles, adjusted for how much of the ball the opponents had.",
      "tackle a lot", "rarely tackle", ["tacklers", "non-tacklers"]),
    m("interceptions", "defending", "Interceptions", "Interceptions", P90, "Passes cut out, adjusted for how much of the ball the opponents had.",
      "read the game", "rarely intercept", ["interceptors", "non-interceptors"]),
    m("clearances", "defending", "Clearances", "Clearances", P90, "Clearances, adjusted for how much of the ball the opponents had.",
      "clear their lines", "rarely clear the ball", ["box defenders", "players who rarely clear"]),
    m("dribbled_past", "defending", "Dribbled past", "Dribbled past", P90, "Times an opponent dribbled past them.",
      "get dribbled past often", "are rarely beaten", ["often-beaten players", "hard-to-beat players"], invert=True),
    m("duel_pct", "duels", "Duels won", "Duel %", PCT, "Share of their one-on-one contests they won, in the air or on the ground.",
      "win their duels", "lose their duels", ["duel winners", "duel losers"], dp=0, n="duels_n", min_n=40),
    m("aerials", "duels", "Aerial duels won", "Aerials", P90, "Headers won against an opponent.",
      "win headers", "rarely win headers", ["aerial threats", "players rarely in the air"]),
    m("fouls", "duels", "Fouls committed", "Fouls", P90, "Fouls they gave away.",
      "foul a lot", "rarely foul", ["frequent foulers", "clean players"], invert=True),
]
KEYS = [x["key"] for x in METRICS]

# Shown on profiles but left out of similarity, because coverage is partial.
EXTRAS = [
    m("xg", "shooting", "Expected goals", "xG", P90, "How many goals their shots were worth, on average, judging by where and how they were taken.",
      "", "", [], dp=2),
    m("xa", "creating", "Expected assists", "xA", P90, "How many goals the chances they set up were worth.",
      "", "", [], dp=2),
    m("recoveries", "defending", "Ball recoveries", "Recoveries", P90, "Loose balls picked up.", "", "", [], dp=1),
    m("rating", "carrying", "Match rating", "Rating", "", "The data provider's own 0 to 10 score, averaged over matches.", "", "", [], dp=2),
]

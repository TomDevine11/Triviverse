"""Metric catalogue: the single definition of every Scout Lab statistic.

Shipped to the frontend verbatim, so what the site says a number means is what
the code computes. `n` names the column holding the sample size behind a rate;
below `min_n` the value is missing (None), never zero.
"""

DIMENSIONS = [
    ("creativity", "Creativity", "Making chances for other people"),
    ("passing", "Passing", "How a player uses the ball: safe, long, forward"),
    ("progression", "Ball progression", "Moving the ball towards goal by passing or carrying it"),
    ("shooting", "Shooting", "Getting into scoring positions and shooting"),
    ("defending", "Defending", "Winning the ball back and protecting the goal"),
    ("involvement", "Involvement", "How much of the ball they see, and where on the pitch"),
]

P90 = "per 90"


def m(key, dim, label, short, unit, definition, hi, lo, dp=2, n=None, min_n=None):
    return dict(key=key, dim=dim, label=label, short=short, unit=unit, definition=definition,
                hi=hi, lo=lo, dp=dp, n=n, min_n=min_n)


METRICS = [
    m("xa", "creativity", "Expected assists", "xA", P90,
      "Add up the xG of every open-play shot this player set up. It rewards making good chances, whether or not the team-mate scored.",
      "create high-quality chances", "create few chances of note"),
    m("chances", "creativity", "Chances created", "Chances", P90,
      "Open-play passes that led straight to a team-mate's shot. Corners and free kicks are left out.",
      "set up lots of shots", "rarely set up a shot"),
    m("box_passes", "creativity", "Passes into the box", "Box passes", P90,
      "Completed open-play passes that start outside the penalty area and end inside it.",
      "feed the penalty area", "seldom pass into the box"),
    m("crosses", "creativity", "Crosses", "Crosses", P90,
      "Open-play crosses attempted.",
      "cross the ball a lot", "hardly ever cross"),
    m("smart_passes", "creativity", "Defence-splitting passes", "Splitting passes", P90,
      "Passes Wyscout tags as 'smart' or 'through': creative balls that try to break a defensive line.",
      "try to split defences", "avoid risky through balls"),

    m("passes", "passing", "Completed passes", "Passes", P90,
      "Open-play passes that reached a team-mate.",
      "complete lots of passes", "complete few passes", dp=1),
    m("pass_pct", "passing", "Pass completion", "Pass %", "%",
      "Share of open-play passes that reached a team-mate.",
      "rarely misplace a pass", "lose the ball with passes more often", dp=1, n="passes_n", min_n=100),
    m("pass_len", "passing", "Average pass length", "Pass length", "m",
      "Average distance of completed open-play passes, in metres.",
      "hit longer passes", "keep passes short", dp=1, n="passes_n", min_n=100),
    m("fwd_pct", "passing", "Forward passing", "Forward %", "%",
      "Share of attempted passes that travel at least 5 metres closer to the opponent's goal line.",
      "look forward first", "pass sideways or back more", dp=1, n="passes_n", min_n=100),

    m("prog_passes", "progression", "Progressive passes", "Prog. passes", P90,
      "Completed passes that take the ball much closer to goal: 30 m closer in your own half, 15 m if it crosses halfway, 10 m in the opponent's half.",
      "move play up the pitch with passes", "make few progressive passes"),
    m("prog_carries", "progression", "Progressive carries", "Prog. carries", P90,
      "Runs with the ball that end in the opponent's half and gain at least 10 m towards goal. The data has no carry event, so we infer a carry from where a player receives the ball and where they next use it.",
      "drive forward with the ball", "rarely carry the ball forward"),
    m("takeons", "progression", "Take-ons won", "Take-ons", P90,
      "Attempts to dribble past an opponent that kept the ball.",
      "beat defenders one-on-one", "rarely take defenders on"),
    m("xt", "progression", "Expected threat added", "xT", P90,
      "Every pitch zone has a value: the chance that having the ball there soon leads to a goal. This adds up how much each completed pass and carry raised that value.",
      "move the ball into dangerous zones", "keep the ball in low-threat zones", dp=3),

    m("npxg", "shooting", "Expected goals (no penalties)", "npxG", P90,
      "Each shot gets a probability of being scored, from its distance, angle and type. Add them up, leaving out penalties.",
      "get into scoring positions", "pose little goal threat"),
    m("shots", "shooting", "Shots", "Shots", P90,
      "All shots except penalties.",
      "shoot often", "rarely shoot"),
    m("xg_shot", "shooting", "Shot quality", "xG per shot", "xG",
      "Average xG of a player's shots. High means close-range chances, low means shots from distance. Needs 10 shots, otherwise it's left blank.",
      "shoot from close range", "shoot from distance", dp=3, n="shots_n", min_n=10),
    m("box_touches", "shooting", "Touches in the box", "Box touches", P90,
      "Times on the ball inside the opponent's penalty area.",
      "get on the ball in the box", "stay out of the opponent's box"),

    m("interceptions", "defending", "Interceptions", "Intercepts", P90,
      "Opponent passes cut out. Adjusted for how much of the ball the opposition had, because you can't intercept when your own team has it.",
      "cut out passes", "make few interceptions"),
    m("def_duels", "defending", "Defensive duels", "Def. duels", P90,
      "Ground duels contested while defending. Adjusted for opposition possession.",
      "get into plenty of tackles", "avoid defensive duels"),
    m("duel_pct", "defending", "Not beaten in duels", "Duel %", "%",
      "Share of defensive ground duels where the attacker didn't get past or keep the ball cleanly.",
      "are hard to get past", "get beaten more in duels", dp=1, n="def_duels_n", min_n=30),
    m("clearances", "defending", "Clearances", "Clearances", P90,
      "Times the ball was cleared from danger. Adjusted for opposition possession.",
      "clear their lines", "make few clearances"),
    m("aerials", "defending", "Aerial duels", "Aerials", P90,
      "Headers contested with an opponent, anywhere on the pitch.",
      "compete in the air", "avoid aerial duels"),
    m("aerial_pct", "defending", "Aerial win rate", "Aerial %", "%",
      "Share of decided aerial duels won. Needs 20 duels, otherwise it's left blank.",
      "win their headers", "lose out in the air", dp=1, n="aerials_n", min_n=20),

    m("touches", "involvement", "Touches", "Touches", P90,
      "Every action on the ball: passes, shots, duels with the ball, touches and clearances.",
      "see a lot of the ball", "see little of the ball", dp=1),
    m("touch_share", "involvement", "Share of team touches", "Touch share", "%",
      "How much of the team's play goes through this player while they're on the pitch. 10% would be an equal share between outfielders.",
      "are central to their team's play", "are on the edge of their team's play", dp=1),
    m("height", "involvement", "How far upfield", "Upfield", "m",
      "Average distance from their own goal line when on the ball, on a 105 m pitch.",
      "play high up the pitch", "play deep", dp=1),
    m("width", "involvement", "How far out wide", "Wide", "m",
      "Average distance from the middle of the pitch when on the ball. The touchline is 34 m away.",
      "hug the touchline", "play centrally", dp=1),
]

KEYS = [x["key"] for x in METRICS]

# Adjectives for naming clusters. Names are assembled from a centroid's strongest traits,
# so a cluster can only be called what its numbers say it is.  key: (high, low)
TAGS = {
    "xa": ("chance-making", "uncreative"), "chances": ("chance-making", "low-creation"),
    "box_passes": ("box-feeding", "box-shy"), "crosses": ("cross-heavy", "non-crossing"),
    "smart_passes": ("line-splitting", "risk-free"), "passes": ("high-volume passing", "low-volume passing"),
    "pass_pct": ("secure passing", "loose passing"), "pass_len": ("long passing", "short passing"),
    "fwd_pct": ("forward-looking", "sideways-passing"), "prog_passes": ("progressive passing", "non-progressive"),
    "prog_carries": ("ball-carrying", "non-carrying"), "takeons": ("dribbling", "non-dribbling"),
    "xt": ("threat-building", "low-threat"), "npxg": ("goal-threatening", "goal-shy"),
    "shots": ("shot-happy", "shot-shy"), "xg_shot": ("close-range", "long-range"),
    "box_touches": ("box-occupying", "box-avoiding"), "interceptions": ("intercepting", "non-intercepting"),
    "def_duels": ("ball-winning", "duel-light"), "duel_pct": ("hard-to-beat", "beatable"),
    "clearances": ("ball-clearing", "rarely clearing"), "aerials": ("aerial", "ground-based"),
    "aerial_pct": ("header-winning", "weak in the air"), "touches": ("ball-dominant", "low-touch"),
    "touch_share": ("ball-dominant", "low-touch"), "height": ("advanced", "deep"), "width": ("wide", "central"),
}

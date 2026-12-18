"""TheStatsAPI player <-> Transfermarkt player: the identity crosswalk every recruitment feature uses.

Evidence, per TheStatsAPI player and each Transfermarkt candidate:
  - club-seasons in common (the two sources' rosters, after matching clubs by roster overlap)
  - name similarity (accents folded; full names, token containment and surnames)
  - nationality
  - date of birth, where Transfermarkt's is known (Premier League squad pages, 2014-2024); within a day
    counts as agreeing, because TheStatsAPI stores some dates a day early

Confidence:
  high       the name agrees (>= 0.85), there is independent support (two shared club-seasons,
             nationality or date of birth) and no rival comes close
  medium     a clear best candidate with a weaker name agreement (>= 0.7), or one shared club-season
             and nothing else
  ambiguous  two candidates are too close to call, or two players claim the same Transfermarkt id
  unmatched  no candidate good enough
Only high and medium are used downstream, and medium is labelled. A date-of-birth contradiction
blocks a match outright.

Run: python scripts/scout-lab/crosswalk.py  (writes data/scout-lab/crosswalk.json and prints the audit)
TM data: TM_DATA, default ~/Desktop/football501/data/pl-history (the scrape caches; never committed).
"""
import glob
import json
import os
import re
import sqlite3
import sys
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).parent))
DB = Path(os.environ.get("SCOUTLAB_DB", Path.home() / "Desktop/scout-lab-private/data/tsa/football.sqlite"))
TM = Path(os.environ.get("TM_DATA", Path.home() / "Desktop/football501/data/pl-history"))
OUT = ROOT / "data/scout-lab/crosswalk.json"
TM_LEAGUE = {"comp_3039": "GB1", "comp_8814": "ES1", "comp_5840": "IT1", "comp_4643": "L1", "comp_0256": "FR1"}
CURRENT = 2026
NAT_ALIAS = {"turkey": "turkiye", "cote d'ivoire": "ivory coast", "korea, south": "south korea", "republic of ireland": "ireland",
             "czech republic": "czechia", "dr congo": "congo dr", "cape verde": "cape verde islands", "united states": "usa",
             "bosnia and herzegovina": "bosnia-herzegovina", "north macedonia": "north macedonia", "curacao": "curacao"}


def fold(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    for a, b in (("ø", "o"), ("ß", "ss"), ("æ", "ae"), ("ł", "l"), ("đ", "d"), ("ı", "i"), ("œ", "oe"), ("-", " "), ("'", ""), (".", " ")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


def nat(s):
    s = fold(s)
    return NAT_ALIAS.get(s, s)


def toks(s):
    return [t for t in fold(s).split() if len(t) > 1 or len(fold(s).split()) == 1]


def name_sim(a_names, b):
    """Best agreement between any of TheStatsAPI's spellings and Transfermarkt's name, 0-1."""
    best = 0.0
    fb, tb = fold(b), set(toks(b))
    for a in a_names:
        if not a:
            continue
        fa, ta = fold(a), set(toks(a))
        if fa == fb:
            return 1.0
        s = SequenceMatcher(None, fa, fb).ratio()
        s = max(s, SequenceMatcher(None, " ".join(sorted(ta)), " ".join(sorted(tb))).ratio())
        if ta and tb:
            small, big = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
            if small <= big:  # one name is the other's subset: "Rodri" / "Rodri Hernández" or "Gabriel" / "Gabriel Magalhães"
                s = max(s, 0.9 if len(small) >= 2 else 0.8)
            elif len(ta & tb) >= 2:
                s = max(s, 0.86)
        best = max(best, s)
    return best


TM_DATE = re.compile(r"^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})")
MON = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def tm_dob(s):
    m = TM_DATE.match(s or "")
    return f"{m[3]}-{MON[m[1]]:02d}-{int(m[2]):02d}" if m else None


def same_day(a, b):
    """Dates of birth agree within a day (one source stores some a day early, a time-zone artefact)."""
    from datetime import date
    if not (a and b):
        return None
    try:
        return abs((date.fromisoformat(a) - date.fromisoformat(b[:10])).days) <= 1
    except ValueError:
        return None


def load_tm():
    """Rosters by (league, season, club) and dates of birth, from the Transfermarkt caches."""
    rosters, names, nats = defaultdict(list), {}, {}
    for lg in set(TM_LEAGUE.values()):
        for f in glob.glob(str(TM / "cache" / lg / "*.json")):
            season, club = Path(f).stem.split("-", 1)
            if int(season) < 2014:
                continue
            d = json.loads(Path(f).read_text())
            for p in d["players"]:
                rosters[(lg, int(season), club)].append(p["id"])
                names[p["id"]] = p["name"]
                nats.setdefault(p["id"], p.get("nat"))
    dobs = {}
    for f in glob.glob(str(TM / "DATA_JSON" / "Season_*" / "*.json")):
        for p in json.loads(Path(f).read_text()).get("players", []):
            d = tm_dob(p.get("dateOfBirth"))
            if d:
                dobs[p["id"]] = d
                nats[p["id"]] = nats.get(p["id"]) or (p.get("nationality") or [None])[0]
    return rosters, names, nats, dobs


def load_tsa(db):
    ph = ",".join("?" * len(TM_LEAGUE))
    q = lambda s, *a: db.execute(s, a).fetchall()
    people = {r[0]: dict(name=r[1], first=r[2], last=r[3], nat=r[4], dob=r[5]) for r in q("select id, name, first_name, last_name, nationality, date_of_birth from players")}
    for r in q("select id, name, first_name, last_name, nationality, date_of_birth from squads_now"):  # youngsters only in squad lists
        people.setdefault(r[0], dict(name=r[1], first=r[2], last=r[3], nat=r[4], dob=r[5]))
    # club-seasons each player appeared in (league matches; squads for the season in progress)
    cs = defaultdict(set)
    for pid, team, comp, year in q(f"""select distinct p.player_id, p.team_id, m.competition_id, s.year from player_match p
                                       join matches m on m.id = p.match_id join seasons s on s.season_id = m.season_id
                                       where m.competition_id in ({ph}) and p.minutes_played > 0""", *TM_LEAGUE):
        cs[pid].add((team, comp, 2000 + int(year[:2])))
    team_comp = dict(q(f"""select distinct m.home_team_id, m.competition_id from matches m join seasons s on s.season_id = m.season_id
                           where m.competition_id in ({ph}) and s.year = '26/27'""", *TM_LEAGUE))
    for pid, team in q("select id, current_team_id from squads_now"):
        if team in team_comp:
            cs[pid].add((team, team_comp[team], CURRENT))
    return people, cs


def match_clubs(people, cs, rosters, tm_names):
    """TheStatsAPI team -> Transfermarkt club, by how many folded names their rosters share."""
    tsa_roster = defaultdict(set)
    for pid, items in cs.items():
        n = fold(people.get(pid, {}).get("name"))
        for team, comp, yr in items:
            tsa_roster[(team, comp, yr)].add(n)
    tm_roster = defaultdict(dict)
    for (lg, yr, club), ids in rosters.items():
        tm_roster[(lg, yr)][club] = {fold(tm_names[i]) for i in ids}
    votes = defaultdict(Counter)
    for (team, comp, yr), names in tsa_roster.items():
        cands = tm_roster.get((TM_LEAGUE[comp], yr), {})
        if not cands:
            continue
        scored = sorted(((len(names & r), c) for c, r in cands.items()), reverse=True)
        best, second = scored[0], scored[1] if len(scored) > 1 else (0, None)
        if best[0] >= 5 and best[0] >= 2 * second[0]:
            votes[team][best[1]] += 1
    return {t: v.most_common(1)[0][0] for t, v in votes.items()}


def build():
    db = sqlite3.connect(DB)
    rosters, tm_names, tm_nats, tm_dobs = load_tm()
    people, cs = load_tsa(db)
    club = match_clubs(people, cs, rosters, tm_names)
    out, claims = {}, defaultdict(list)
    for pid, items in cs.items():
        p = people.get(pid)
        if not p:
            continue
        shared = Counter()
        for team, comp, yr in items:
            c = club.get(team)
            if c is None:
                continue
            for tid in rosters.get((TM_LEAGUE[comp], yr, c), []):
                shared[tid] += 1
        spell = [p["name"], f"{p['first'] or ''} {p['last'] or ''}".strip()]
        cands = []
        for tid, k in shared.items():
            s = name_sim(spell, tm_names[tid])
            if s < 0.5:
                continue
            nat_ok = bool(p["nat"] and tm_nats.get(tid) and nat(p["nat"]) == nat(tm_nats[tid]))
            d = tm_dobs.get(tid)
            dob = same_day(d, p["dob"])
            score = s + 0.05 * min(k, 4) + (0.1 if nat_ok else 0) + {True: 0.3, False: -1, None: 0}[dob]
            cands.append(dict(tm=tid, sim=round(s, 3), shared=k, nat=nat_ok, dob=dob, score=round(score, 3)))
        cands.sort(key=lambda c: (-c["score"], c["tm"]))
        conf, best = "unmatched", None
        if cands:
            b = cands[0]
            margin = b["score"] - (cands[1]["score"] if len(cands) > 1 else 0)
            support = b["shared"] >= 2 or b["nat"] or b["dob"] is True
            if b["dob"] is False:
                conf = "unmatched"
            elif margin < 0.15 and len(cands) > 1 and cands[1]["sim"] >= 0.7:
                conf, best = "ambiguous", b
            elif (b["sim"] >= 0.85 and support) or (b["dob"] is True and b["sim"] >= 0.6):
                conf, best = "high", b
            elif b["sim"] >= 0.7:
                conf, best = "medium", b
        out[pid] = dict(tm=best["tm"] if best and conf in ("high", "medium") else None, conf=conf,
                        evidence=best, rival=cands[1] if len(cands) > 1 else None, clubSeasons=len(items))
        if out[pid]["tm"]:
            claims[out[pid]["tm"]].append(pid)
    # One Transfermarkt player, one TheStatsAPI player: a double claim is ambiguous unless one side is clearly better.
    for tid, pids in claims.items():
        if len(pids) < 2:
            continue
        ranked = sorted(pids, key=lambda x: -out[x]["evidence"]["score"])
        top, nxt = out[ranked[0]]["evidence"]["score"], out[ranked[1]]["evidence"]["score"]
        for x in ranked[(1 if top - nxt >= 0.2 else 0):]:
            out[x].update(tm=None, conf="ambiguous", duplicate=True)
    return out, club, tm_dobs, people


def audit(out, people, tm_dobs, db):
    """Counts, and an independent check: dates of birth, for matches made where the date wasn't the deciding evidence."""
    c = Counter(v["conf"] for v in out.values())
    current = {r[0] for r in db.execute("select id from squads_now")}
    cur = Counter(out[p]["conf"] for p in current if p in out)
    dob_checked = dob_agree = 0
    for pid, v in out.items():
        e = v["evidence"]
        if v["tm"] and e and e["sim"] >= 0.85 and (e["shared"] >= 2 or e["nat"]):  # high without needing the date
            d = tm_dobs.get(v["tm"])
            if d and people[pid]["dob"]:
                dob_checked += 1
                dob_agree += bool(same_day(d, people[pid]["dob"]))
    return dict(players=len(out), byConfidence=dict(c), currentSquads=dict(cur), currentSquadPlayers=len(current),
                dobCheck=dict(checked=dob_checked, agree=dob_agree))


def main():
    db = sqlite3.connect(DB)
    out, club, tm_dobs, people = build()
    a = audit(out, people, tm_dobs, db)
    a["clubsMatched"] = len(club)
    examples = dict(ambiguous=[], unmatched=[])
    for pid, v in sorted(out.items()):
        if v["conf"] in examples and len(examples[v["conf"]]) < 15 and v["clubSeasons"] >= 3:
            examples[v["conf"]].append(dict(id=pid, name=people[pid]["name"], best=v["evidence"], rival=v["rival"]))
    a["examples"] = examples
    OUT.parent.mkdir(parents=True, exist_ok=True)
    rows = {pid[3:]: [v["tm"], v["conf"][0], v["evidence"]["sim"] if v["evidence"] else None,
                      v["evidence"]["shared"] if v["evidence"] else 0] for pid, v in sorted(out.items())}
    OUT.write_text(json.dumps(dict(meta=dict(columns=["tm", "confidence (h/m/a/u)", "nameSimilarity", "sharedClubSeasons"],
                                             clubs={k[3:]: v for k, v in sorted(club.items())}, audit={k: v for k, v in a.items() if k != "examples"}),
                                   players=rows), separators=(",", ":"), ensure_ascii=False))
    print(json.dumps({k: v for k, v in a.items() if k != "examples"}, indent=1))
    for k, v in examples.items():
        print(k)
        for e in v[:8]:
            print("  ", e["name"], e["best"], e["rival"])
    return out


if __name__ == "__main__":
    main()

"""player_seasons.csv -> the JSON the site ships (src/scoutlab/data/).

dataset.json     players, metric values, metric catalogue, scaler, provenance, validation
archetypes.json  K-Means + PCA for every population and number of clusters

The browser re-runs the same nearest-neighbour and K-Means steps on these numbers;
fixtures.json holds scikit-learn's answers, and test/scoutlab.test.js checks they agree.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans, kmeans_plusplus
from sklearn.decomposition import PCA
from sklearn.metrics import adjusted_rand_score, silhouette_samples
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import RobustScaler, StandardScaler

from metrics import DIMENSIONS, KEYS, METRICS, TAGS

ROOT = Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / "data/scout-lab", ROOT / "src/scoutlab/data"
REF_MIN, SHOW_MIN, CLIP = 900, 450, 3.0
DIM_OF = {m["key"]: m["dim"] for m in METRICS}
N_DIM = {d: sum(v == d for v in DIM_OF.values()) for d, _, _ in DIMENSIONS}
WEIGHTS = np.array([1 / N_DIM[DIM_OF[k]] / len(DIMENSIONS) for k in KEYS])  # every dimension counts equally
DP = {m["key"]: m["dp"] + 1 for m in METRICS}
POPULATIONS = [("ALL", "All outfield players", range(3, 9)), ("DEF", "Defenders", range(2, 7)),
               ("MID", "Midfielders", range(2, 7)), ("FWD", "Forwards", range(2, 6))]
SEEDS = 60


def zscores(df, mean, sd):
    return ((df[KEYS] - mean) / sd).clip(-CLIP, CLIP)


def city_block(a, b, w=WEIGHTS):
    """Weighted mean absolute gap over the metrics both players have."""
    ok = ~(np.isnan(a) | np.isnan(b))
    return float((w[ok] * np.abs(a[ok] - b[ok])).sum() / w[ok].sum())


def cosine(a, b, w=WEIGHTS):
    ok = ~(np.isnan(a) | np.isnan(b))
    a, b, w = a[ok], b[ok], w[ok]
    return float((w * a * b).sum() / np.sqrt((w * a * a).sum() * (w * b * b).sum()))


def twin_test(season, halves):
    """Split every player's season into odd and even matches. Search for one half among all
    the other halves. A good similarity measure should find the same player."""
    a, b = halves[halves.half == 0], halves[halves.half == 1]
    ids = [i for i in season.index if i in a.index and i in b.index and a.minutes[i] >= 400 and b.minutes[i] >= 400]
    A0, B0, res, ranks = a.loc[ids, KEYS], b.loc[ids, KEYS], [], None
    med = season[KEYS].median()
    for sname, S in (("Standard", StandardScaler()), ("Robust", RobustScaler())):
        S.fit(season[KEYS].fillna(med))
        A, B = [np.clip(S.transform(x.fillna(med)), -CLIP, CLIP) for x in (A0, B0)]
        wa, wb = A * np.sqrt(WEIGHTS), B * np.sqrt(WEIGHTS)
        dist = {
            "City-block": (np.abs(A[:, None] - B[None]) * WEIGHTS).sum(-1),
            "Cosine": 1 - (wa @ wb.T) / np.linalg.norm(wa, axis=1)[:, None] / np.linalg.norm(wb, axis=1),
            "Euclidean": np.sqrt(((wa[:, None] - wb[None]) ** 2).sum(-1)),
        }
        for mname, D in dist.items():
            rank = (D < np.diag(D)[:, None]).sum(1) + 1
            res.append(dict(scaler=sname, method=mname, top1=round(float((rank == 1).mean()), 3),
                            top5=round(float((rank <= 5).mean()), 3), mrr=round(float((1 / rank).mean()), 3)))
            if (sname, mname) == ("Standard", "City-block"):
                ranks = dict(zip(ids, rank.tolist()))
    return dict(n=len(ids), chance=round(1 / len(ids), 4), results=res), ranks


def self_scores(season, halves, mean, sd, gap):
    """How high does a player score against themselves? Odd matches v even matches: the practical
    ceiling for a match score, because form and opponents change."""
    a, b = [zscores(halves[halves.half == h], mean, sd) for h in (0, 1)]
    g, out = np.array([gap[k] for k in KEYS]), {"cityblock": [], "cosine": []}
    mins = [halves[halves.half == h].minutes for h in (0, 1)]
    for i in season.index:
        if i in a.index and i in b.index and min(mins[0][i], mins[1][i]) >= 400:
            x, y = a.loc[i].values, b.loc[i].values
            ok = ~(np.isnan(x) | np.isnan(y))
            base = (WEIGHTS[ok] * g[ok]).sum() / WEIGHTS[ok].sum()
            out["cityblock"].append(100 * (1 - city_block(x, y) / base))
            out["cosine"].append(100 * cosine(x, y))
    return {k: round(float(np.median(v))) for k, v in out.items()}


def reliability(season, halves):
    """Spearman-Brown split-half reliability: does a stat repeat from one half of the season to the other?"""
    ids = season.index[season.minutes >= 1800]
    a, b = [halves[halves.half == h].reindex(ids) for h in (0, 1)]
    out = {}
    for k in KEYS:
        r = a[k].corr(b[k])
        out[k] = round(float(2 * r / (1 + r)), 2)
    return out


def name_cluster(c, taken, corr):
    """Two strongest, non-redundant traits. Being low on something is weaker evidence of a style."""
    score = {k: (v if v > 0 else -0.7 * v) for k, v in c.items()}
    picked = []
    for k in sorted(score, key=score.get, reverse=True):
        tag = TAGS[k][0 if c[k] > 0 else 1]
        if tag.split()[-1] in [t.split()[-1] for _, t in picked] or any(abs(corr.loc[k, j]) > 0.8 for j, _ in picked):
            continue
        picked.append((k, tag))
        if len(picked) >= 2:
            name = ", ".join(t for _, t in picked)
            if name not in taken or len(picked) == 4:
                break
    name = ", ".join(t for _, t in picked)
    return name[0].upper() + name[1:]


def lloyd_labels(X, init):
    return KMeans(len(init), init=X[init], n_init=1, max_iter=300, tol=0, algorithm="lloyd").fit(X)


def cluster(pop, label, ks, season):
    s = season if pop == "ALL" else season[season.role == pop]
    med, raw = s[KEYS].median(), s[KEYS]
    filled = raw.fillna(med)
    mean, sd = filled.mean().round(5), filled.std(ddof=0).round(5)
    Z = zscores(filled, mean, sd)
    X = Z.values * np.sqrt(WEIGHTS)
    pca = PCA(2, svd_solver="full").fit(X)
    flip = np.ones(2)
    # Fix the arbitrary signs: right = plays higher up, up = more involved.
    for ax, key in ((0, "height"), (1, "touches")):
        if pca.components_[ax][KEYS.index(key)] < 0:
            flip[ax] = -1
    xy = pca.transform(X) * flip
    corr = filled.corr()
    sols = {}
    for k in ks:
        best = None
        for seed in range(SEEDS):
            _, idx = kmeans_plusplus(X, k, random_state=seed)
            km = lloyd_labels(X, idx)
            if best is None or km.inertia_ < best[0].inertia_ - 1e-9:
                best = (km, idx)
        km, idx = best
        order = np.argsort([s.height[km.labels_ == c].mean() for c in range(k)])  # deepest group first
        remap = {int(o): n for n, o in enumerate(order)}
        lab = np.array([remap[int(l)] for l in km.labels_])
        cent = km.cluster_centers_[order]
        sil = silhouette_samples(X, lab)
        rng, aris = np.random.default_rng(7), []
        for b in range(30):  # refit on 80% of players: do the same groups come back?
            sub = rng.choice(len(X), int(.8 * len(X)), replace=False)
            aris.append(adjusted_rand_score(lab[sub], KMeans(k, n_init=5, random_state=b).fit_predict(X[sub])))
        D = np.linalg.norm(X[:, None] - cent[None], axis=-1)
        groups, taken = [], []
        for c in range(k):
            z = dict(zip(KEYS, cent[c] / np.sqrt(WEIGHTS)))
            nm = name_cluster(z, taken, corr)
            taken.append(nm)
            members = np.flatnonzero(lab == c)
            groups.append(dict(name=nm, size=len(members), z=[round(float(v), 3) for v in z.values()],
                               reps=[int(s.index[i]) for i in members[np.argsort(D[members, c])][:5]],
                               roles=s.role.iloc[members].value_counts().to_dict()))
        sols[str(k)] = dict(init=[int(i) for i in idx[order]], labels=lab.tolist(), groups=groups,
                            inertia=round(float(km.inertia_), 3), silhouette=round(float(sil.mean()), 3),
                            stability=round(float(np.mean(aris)), 3))
    explained = 1 - np.array([sols[str(k)]["inertia"] for k in ks]) / float(((X - X.mean(0)) ** 2).sum())
    for k, e in zip(ks, explained):
        sols[str(k)]["explained"] = round(float(e), 3)
    return dict(label=label, ids=[int(i) for i in s.index], mean=mean.tolist(), sd=sd.tolist(), median=med.round(5).tolist(),
                xy=[[round(float(a), 3), round(float(b), 3)] for a, b in xy],
                pca=dict(variance=[round(float(v), 3) for v in pca.explained_variance_ratio_],
                         loadings=[(pca.components_[a] * flip[a]).round(4).tolist() for a in (0, 1)],
                         center=pca.mean_.round(5).tolist()),
                solutions=sols)


def main():
    tab = pd.read_csv(SRC / "player_seasons.csv", index_col="wy", dtype={"tm": str, "now": str})
    halves = pd.read_csv(SRC / "split_halves.csv", index_col="wy")
    ren = {f"m_{k}": k for k in KEYS}
    tab, halves = tab.rename(columns=ren), halves.rename(columns=ren)
    tab = tab[(tab.role != "GKP") & (tab.minutes >= SHOW_MIN)].sort_values("minutes", ascending=False)
    for k in KEYS:
        tab[k] = tab[k].round(DP[k])
    ref = tab[tab.minutes >= REF_MIN]
    mean, sd = ref[KEYS].mean().round(5), ref[KEYS].std(ddof=0).round(5)
    Z = zscores(tab, mean, sd)

    # Average gap between two random reference players, per metric: the "0" of the score scale.
    zr = Z.loc[ref.index]
    gap = {}
    for k in KEYS:
        v = zr[k].dropna().values
        gap[k] = round(float(np.abs(v[:, None] - v[None]).sum() / (len(v) * (len(v) - 1))), 5)

    twin, ranks = twin_test(ref, halves)
    twin["selfScore"] = self_scores(ref, halves, mean, sd, gap)
    rel = reliability(ref, halves)
    quality = json.load(open(SRC / "quality.json"))
    season_end = pd.Timestamp("2018-05-13")
    teams = {t["id"]: t["name"] for t in json.load(open(ROOT / "src/data/canonical/teams.generated.json"))["teams"]}

    players = []
    for wy, r in tab.iterrows():
        players.append(dict(
            id=int(wy), tm=r.tm if isinstance(r.tm, str) else None, name=r["name"], club=r.club, pos=r.role,
            age=int((season_end - pd.Timestamp(r.born)).days // 365.25), nat=r.nat, min=int(r.minutes), apps=int(r.apps),
            goals=int(r.goals), assists=int(r.assists), now=teams.get(r.now) if isinstance(r.now, str) else None,
            twin=ranks.get(wy), v=[None if pd.isna(r[k]) else float(r[k]) for k in KEYS]))
    dataset = dict(
        season=dict(id="2017", label="2017/18", competition="Premier League"),
        refMinutes=REF_MIN, showMinutes=SHOW_MIN, clip=CLIP, refCount=len(ref),
        dimensions=[dict(key=k, label=l, blurb=b) for k, l, b in DIMENSIONS],
        metrics=[dict(key=m["key"], dim=m["dim"], label=m["label"], short=m["short"], unit=m["unit"], dp=m["dp"],
                      definition=m["definition"], hi=m["hi"], lo=m["lo"], mean=float(mean[m["key"]]), sd=float(sd[m["key"]]),
                      gap=gap[m["key"]], reliability=rel[m["key"]]) for m in METRICS],
        source=dict(name="Wyscout match events, 2017/18",
                    citation="Pappalardo, L., Cintia, P., Rossi, A. et al. A public data set of spatio-temporal match events in soccer competitions. Scientific Data 6, 236 (2019).",
                    url="https://doi.org/10.6084/m9.figshare.c.4415000", licence="CC BY 4.0",
                    licenceUrl="https://creativecommons.org/licenses/by/4.0/"),
        quality={k: quality[k] for k in ("matches", "events", "appsExact", "goalsExact", "goalsWithin1", "xg")},
        twin=twin, players=players)
    OUT.mkdir(parents=True, exist_ok=True)
    dump = lambda o, f: open(f, "w").write(json.dumps(o, ensure_ascii=False, separators=(",", ":")))
    dump(dataset, OUT / "dataset.json")

    arch = {p: cluster(p, l, ks, ref) for p, l, ks in POPULATIONS}
    dump(dict(weights=[round(float(w), 6) for w in WEIGHTS], minutes=REF_MIN, populations=arch), OUT / "archetypes.json")

    # scikit-learn's own neighbours, for the browser parity test.
    Zv, fixtures = Z.values, []
    skew = WEIGHTS * np.array([3.0 if DIM_OF[k] == "creativity" else 0.5 if DIM_OF[k] == "defending" else 1.0 for k in KEYS])
    for wname, w in (("equal", WEIGHTS), ("creative", skew / skew.sum())):
        for mname, fn in (("cityblock", lambda a, b, w=w: city_block(a, b, w)), ("cosine", lambda a, b, w=w: 1 - cosine(a, b, w))):
            filled = np.where(np.isnan(Zv), 99.0, Zv)  # sklearn rejects NaN; 99 marks "missing" for the callable
            wrap = lambda a, b, fn=fn: fn(np.where(a == 99, np.nan, a), np.where(b == 99, np.nan, b))
            nn = NearestNeighbors(n_neighbors=11, algorithm="brute", metric=wrap).fit(filled)
            for pid in (38021, 8717, 25747, 7905, 12829):
                if pid not in tab.index:
                    continue
                d, i = nn.kneighbors(filled[[tab.index.get_loc(pid)]])
                fixtures.append(dict(weights=wname, method=mname, query=pid, ids=[int(tab.index[j]) for j in i[0] if tab.index[j] != pid][:10],
                                     dist=[round(float(x), 6) for x, j in zip(d[0], i[0]) if tab.index[j] != pid][:10]))
    dump(fixtures, ROOT / "test/fixtures/scoutlab-neighbours.json")

    nm = tab["name"]
    print("players", len(tab), "reference", len(ref)); print(twin); print(rel)
    for f in fixtures[:10]:
        print(f["method"], nm[f["query"]], "->", [nm[i] for i in f["ids"][:6]], f["dist"][0])
    for p, a in arch.items():
        print("==", p, "PCA", a["pca"]["variance"])
        for k, s in a["solutions"].items():
            print(" k", k, "sil", s["silhouette"], "stab", s["stability"], "expl", s["explained"])
            for g in s["groups"]:
                print("    ", g["size"], g["name"], "|", ", ".join(nm[i] for i in g["reps"]), g["roles"])


if __name__ == "__main__":
    main()

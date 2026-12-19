// The general player query: filter the player-seasons by any mix of season, league, position,
// age, club, minutes and stat thresholds, then rank them by one stat or a blend of several.
// It answers the long tail of questions no fixed report covers ("Serie A midfielders under 23
// who make lots of key passes but are rarely dispossessed"), and it is the plan an AI reading
// of a question most often produces. Everything is computed here from the loaded data: a plan
// only says what to compute, never what the answer is.
//
// Params (all optional):
//   season     '2024/25' | 'any' (every season, each player-season on its own) | null (latest complete)
//   leagues    ['PL', 'LL', 'SA', 'BL', 'L1']
//   group      'DEF' | 'MID' | 'FWD'
//   families   ['cb','fb','cm','am','wide','cf']: playing role, read from each season's statistical
//              profile by the recruitment model (finer than the data's DEF/MID/FWD)
//   minAge, maxAge, minMinutes
//   clubs      club names as they appear in the data (resolved by the caller)
//   where      [{ field, op, value }]  op: 'abovePct' | 'belowPct' (percentile within the filtered
//              players, 0–100) or 'atLeast' | 'atMost' (raw: for totals, minutes, age)
//   rank       { fields: [field, …], dir: 'high' | 'low' }  one field ranks by its exact value;
//              several rank by the average of their percentiles
//   limit      rows to show (default 15, at most 25)
// A field is one of the 23 stat keys (index.metrics) or a BASIC key below.

import { loadPlayer, playerPath } from '../lab'
import { percentileOf } from '../viz/scale'
import { LEAGUE_SHORT, POS_WORD, SOURCE, block, completeSeasons, list, plural, short, sub } from './common'

export const BASIC = {
  goals_total: { label: 'Goals (season total)', unit: 'goals', get: r => r.goals },
  assists_total: { label: 'Assists (season total)', unit: 'assists', get: r => r.assists },
  contributions_total: { label: 'Goals + assists (season total)', unit: 'goal contributions', get: r => (r.goals ?? 0) + (r.assists ?? 0) },
  minutes: { label: 'Minutes played', unit: 'minutes', get: r => r.min },
  apps: { label: 'Appearances', unit: 'appearances', get: r => r.apps },
  age: { label: 'Age', unit: 'years', get: r => r.age },
}
const OPS = new Set(['abovePct', 'belowPct', 'atLeast', 'atMost'])
export const FAMILY_WORD = { cb: 'centre-backs', fb: 'full-backs', cm: 'central midfielders', am: 'attacking midfielders', wide: 'wingers', cf: 'centre-forwards' }

const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** One field's label, how to read it from a row, and how to format its exact value. */
export function fieldInfo(index, key) {
  const k = index.metrics.findIndex(m => m.key === key)
  if (k >= 0) {
    const m = index.metrics[k]
    return { key, k, metric: m, label: m.label, per90: m.unit === 'per 90', z: r => r.z[k], fmt: v => v == null ? 'n/a' : `${v.toFixed(m.dp)}${m.unit === '%' ? '%' : m.unit === 'm' ? ' m' : ''}` }
  }
  const b = BASIC[key]
  return b ? { key, basic: b, label: b.label, z: b.get, fmt: v => v == null ? 'n/a' : Math.round(v).toLocaleString('en-GB') } : null
}

/** Checks a plan's params; returns a list of problems in plain words (empty when it can run). */
export function validateQuery(p, index) {
  const bad = []
  for (const c of p.where || []) {
    if (!fieldInfo(index, c.field)) bad.push(`unknown stat “${c.field}”`)
    if (!OPS.has(c.op)) bad.push(`unknown comparison “${c.op}”`)
    if (typeof c.value !== 'number' || !Number.isFinite(c.value)) bad.push(`no number for ${c.field}`)
    if ((c.op === 'abovePct' || c.op === 'belowPct') && fieldInfo(index, c.field)?.basic) bad.push(`${c.field} takes an exact number, not a percentile`)
  }
  for (const f of p.rank?.fields || []) if (!fieldInfo(index, f)) bad.push(`unknown stat “${f}”`)
  for (const l of p.leagues || []) if (!LEAGUE_SHORT[l]) bad.push(`unknown league “${l}”`)
  if (p.group && !POS_WORD[p.group]) bad.push(`unknown position “${p.group}”`)
  for (const f of p.families || []) if (!FAMILY_WORD[f]) bad.push(`unknown role “${f}”`)
  if (p.season && p.season !== 'any' && !index.seasons.some(s => s.season === p.season)) bad.push(`no data for ${p.season}`)
  return bad
}

const pctWord = c => c.op === 'abovePct' ? `top ${Math.max(1, Math.round(100 - c.value))}%` : `bottom ${Math.max(1, Math.round(c.value))}%`

/** The plan in short labelled pieces, for the "I read this as" strip. */
export function describeQuery(p, index) {
  const latest = index.seasons.filter(s => s.complete).map(s => s.season).sort().at(-1)
  const chips = [
    ['Season', p.season === 'any' ? 'any season' : p.season || `${latest} (latest complete)`],
    p.leagues?.length ? ['League', list(p.leagues.map(l => LEAGUE_SHORT[l]))] : ['League', 'all five'],
    p.families?.length ? ['Role', list(p.families.map(f => FAMILY_WORD[f]))] : p.group && ['Position', POS_WORD[p.group]],
    p.minAge != null && ['Age from', String(p.minAge)],
    p.maxAge != null && ['Age up to', String(p.maxAge)],
    p.clubs?.length && ['Club', list(p.clubs)],
    p.minMinutes != null && ['Minutes', `${p.minMinutes}+`],
    ...(p.where || []).map(c => {
      const f = fieldInfo(index, c.field)
      if (!f) return null
      return [f.label, c.op === 'atLeast' ? `at least ${c.value}` : c.op === 'atMost' ? `at most ${c.value}` : pctWord(c)]
    }),
    p.rank?.fields?.length && ['Ranked by', `${p.rank.dir === 'low' ? 'lowest ' : ''}${list(p.rank.fields.map(f => fieldInfo(index, f)?.label.toLowerCase() ?? f))}${p.rank.fields.length > 1 ? ' (combined)' : ''}`],
  ]
  return chips.filter(x => x && x[1])
}

export async function queryReport(p, { index, recruit, loaders = {} }) {
  const problems = validateQuery(p, index)
  if (problems.length) return { empty: `That question asked for something the data can’t do: ${list(problems)}.` }
  const done = completeSeasons(index)
  const current = index.seasons.find(s => !s.complete)?.season
  const latest = index.seasons.filter(s => s.complete).map(s => s.season).sort().at(-1)
  const season = p.season === 'any' ? null : (p.season || latest)
  const min = p.minMinutes ?? (season && season === current ? index.showMinutes : index.refMinutes)
  const clubs = (p.clubs || []).map(norm)
  const limit = Math.max(3, Math.min(25, p.limit || 15))
  const families = p.families?.length && recruit ? p.families : null
  const familyOf = r => recruit.roles[recruit.byId.get(r.id)?.role]?.family

  // Base population, then each stat condition in turn, counting as we go so an empty answer
  // can say which condition emptied it.
  const steps = []
  let pool = index.players.filter(r => r.min >= min && (!season || r.season === season) && (season ? true : done.has(r.season))
    && (!p.leagues?.length || p.leagues.includes(r.league)) && (!p.group || r.pos === p.group)
    && (p.minAge == null || (r.age != null && r.age >= p.minAge)) && (p.maxAge == null || (r.age != null && r.age <= p.maxAge))
    && (!clubs.length || r.club.split(' / ').some(c => clubs.includes(norm(c))))
    && (!families || families.includes(familyOf(r))))
  steps.push({ label: 'season, league, position, age, club and minutes', n: pool.length })
  if (!pool.length) return { empty: `No players with ${min}+ minutes fit ${describeScope(p, season, min)}.` }

  // Percentiles compare with the player's peers: everyone in the same season(s), leagues and
  // position group who played the minutes, not only the narrower group asked about. "Young
  // wingers who dribble a lot" means a lot for an attacker, not a lot for a young winger.
  const base = pool
  const peers = index.players.filter(r => r.min >= min && (!season || r.season === season) && (season ? true : done.has(r.season))
    && (!p.leagues?.length || p.leagues.includes(r.league)) && (!p.group || r.pos === p.group))
  const cols = new Map()
  const col = f => {
    if (!cols.has(f.key)) cols.set(f.key, peers.map(f.z).filter(v => v != null).sort((a, b) => a - b))
    return cols.get(f.key)
  }
  const pctOf = (f, r) => percentileOf(f.z(r), col(f))
  const meets = (c, r) => {
    const v = c.op === 'atLeast' || c.op === 'atMost' ? (c.f.basic ? c.f.basic.get(r) : null) : pctOf(c.f, r)
    if (v == null) return false
    return c.op === 'abovePct' ? v >= c.value : c.op === 'belowPct' ? v <= c.value : c.op === 'atLeast' ? v >= c.value : v <= c.value
  }
  let conds = (p.where || []).map(c => ({ ...c, f: fieldInfo(index, c.field) }))
  let relaxed = null
  for (const c of conds) {
    pool = pool.filter(r => meets(c, r))
    steps.push({ label: `${c.f.label.toLowerCase()} ${c.op === 'atLeast' ? `at least ${c.value}` : c.op === 'atMost' ? `at most ${c.value}` : pctWord(c)}`, n: pool.length })
    if (!pool.length) {
      // Nobody meets every condition: show the near misses (everyone who meets the others)
      // rather than nothing, and say which condition was relaxed.
      relaxed = steps.pop().label
      pool = base.filter(r => conds.filter(x => x !== c).every(x => meets(x, r)))
      conds = conds.filter(x => x !== c).concat({ ...c, relaxedOnly: true })
      if (!pool.length) return { empty: `${base.length.toLocaleString('en-GB')} players fit ${describeScope(p, season, min)}, but none of them had ${list(steps.slice(1).map(s => s.label).concat(relaxed))} together. Loosen a condition and try again.` }
      break
    }
  }

  // Ranking: an explicit field list, else the first condition's field, else minutes.
  const rankFields = (p.rank?.fields?.length ? p.rank.fields : conds.length ? [conds[0].field] : ['minutes']).map(f => fieldInfo(index, f))
  const dir = p.rank?.dir === 'low' || (!p.rank?.fields?.length && conds[0]?.op === 'belowPct') ? 'low' : 'high'
  const sign = dir === 'low' ? 1 : -1
  const blend = rankFields.length > 1
  const scoreOf = r => blend ? avg(rankFields.map(f => pctOf(f, r))) : rankFields[0].z(r)
  let ranked = pool.map(r => ({ r, s: scoreOf(r) })).filter(x => x.s != null).sort((a, b) => sign * (a.s - b.s) || b.r.min - a.r.min)
  // Fewer than five full fits: top the list up with the nearest fits (most conditions met,
  // then the ranking), each labelled with what it misses.
  const active = conds.filter(c => !c.relaxedOnly)
  if (ranked.length < 5 && active.length) {
    const inPool = new Set(pool.map(r => r.id))
    const near = base.filter(r => !inPool.has(r.id)).map(r => ({ r, s: scoreOf(r), miss: active.filter(c => !meets(c, r)) }))
      .filter(x => x.s != null && x.miss.length < active.length).sort((a, b) => a.miss.length - b.miss.length || sign * (a.s - b.s)).slice(0, 10 - ranked.length)
    ranked = ranked.concat(near.map(x => ({ ...x, near: true })))
  }
  const fullFits = ranked.filter(x => !x.near).length

  // A single stat ranks by its exact value from each player's season file (standard scores
  // find the candidates; per-90 values across leagues decide the order), as the ranking report does.
  const single = !blend && rankFields[0].metric
  const load = loaders.player || loadPlayer
  const shown = ranked.slice(0, single ? Math.min(ranked.length, limit + 15) : limit)
  const files = await Promise.all(shown.map(x => load(x.r.pid).catch(() => null)))
  const exact = (x, i, k) => files[i]?.seasons.find(s => s.key === x.r.skey)?.v?.[k] ?? null
  let rows = shown.map((x, i) => ({ ...x, i, v: single ? exact(x, i, rankFields[0].k) : blend ? x.s : rankFields[0].z(x.r) }))
  if (single) rows = rows.filter(x => x.v != null).sort((a, b) => (a.near ? 1 : 0) - (b.near ? 1 : 0) || sign * (a.v - b.v) || b.r.min - a.r.min)
  rows = rows.slice(0, limit)
  if (!rows.length) return { empty: 'The detailed numbers for these players did not load.' }

  const subOf = x => x.near ? `Near fit, misses ${list(x.miss.map(c => c.f.label.toLowerCase()))} · ${sub(x.r)}` : sub(x.r)
  const show = [...new Map([...rankFields, ...conds.map(c => c.f)].map(f => [f.key, f])).values()]
  const valueText = (x, f) => f.metric ? f.fmt(exact(x, x.i, f.k)) : f.fmt(f.z(x.r))
  const fmtRank = x => blend ? `${Math.round(x.v)}` : single ? rankFields[0].fmt(x.v) : rankFields[0].fmt(x.v)
  const rankLabel = blend ? `Combined: ${list(rankFields.map(f => f.label.toLowerCase()))}` : `${rankFields[0].label}${rankFields[0].per90 ? ' per 90' : ''}`
  const scope = describeScope(p, season, min)
  const leader = rows[0]
  const condText = steps.length > 1 ? ` with ${list(steps.slice(1).map(s => s.label))}` : ''

  return {
    eyebrow: 'Custom query',
    headline: blend ? `${leader.r.name} ranks first on ${rankFields.map(f => (f.metric?.short || f.label).toLowerCase()).join(' + ')}` : `${leader.r.name} ${dir === 'low' ? 'has the lowest' : 'leads on'} ${rankFields[0].label.toLowerCase()}${rankFields[0].per90 ? ' per 90' : ''}`,
    dek: `${steps.length > 1 ? `${plural(fullFits, 'player')} of ${base.length.toLocaleString('en-GB')} (${scope}) ${fullFits === 1 ? 'meets' : 'meet'} every condition: ${list(steps.slice(1).map(s => s.label))}.` : `${plural(base.length, 'player')} fit ${scope}.`}${fullFits < rows.length && steps.length > 1 ? ' The rest of the list are the nearest fits.' : ''} ${leader.r.name} (${leader.r.club}, ${leader.r.season}) ${blend ? `scores ${fmtRank(leader)} out of 100 on the combined measure` : `recorded ${fmtRank(leader)}${rankFields[0].per90 ? ' per 90 minutes' : ''}`}.`,
    assumptions: [
      relaxed ? `Nobody met every condition, so this list drops “${relaxed}”: it shows everyone who meets the rest, with that stat in the table so you can see how close each comes.` : null,
      p.season ? null : `No season named: used ${latest}, the latest complete season.`,
      p.season === 'any' ? 'Any season: each player-season is judged on its own, so one player can appear more than once.' : null,
      season === current ? `${season} is in progress, so the minimum is ${min} minutes and the numbers can still change.` : null,
      families ? `Roles (${list(families.map(f => FAMILY_WORD[f]))}) are read from each player’s statistical profile that season, not a team sheet: a full-back who plays like a winger counts as a winger.` : null,
      conds.some(c => c.op === 'abovePct' || c.op === 'belowPct') || blend ? `Percentiles compare each player with his peers: every ${p.group ? POS_WORD[p.group].slice(0, -1) : 'player'} in ${season || 'any season'}${p.leagues?.length ? ` in ${list(p.leagues.map(l => LEAGUE_SHORT[l]))}` : ''} with ${min}+ minutes (${peers.length.toLocaleString('en-GB')} player-seasons), using standard scores against each league-season.` : null,
    ].filter(Boolean),
    confidence: { level: fullFits >= 5 ? 'high' : 'medium', text: fullFits >= 5 ? `Every number is computed from the season data for ${base.length.toLocaleString('en-GB')} qualifying players.` : `Only ${plural(fullFits, 'player')} ${fullFits === 1 ? 'fits' : 'fit'} every condition, so the list is topped up with the nearest fits, each marked with what it misses.` },
    blocks: [
      block.findings([
        `${rows.length >= 3 ? 'Top three' : 'Top'}: ${list(rows.slice(0, 3).map(x => `${x.r.name} (${x.r.club}, ${x.r.season}) ${fmtRank(x)}`))}.`,
        steps.length > 1 ? `Filters narrowed ${plural(steps[0].n, 'player')} to ${pool.length.toLocaleString('en-GB')}: ${steps.slice(1).map(s => `${s.label} left ${s.n.toLocaleString('en-GB')}`).join('; ')}.` : null,
        mix(rows),
      ]),
      block.stats([
        { label: dir === 'low' ? 'Lowest' : 'Leader', value: short(leader.r), note: fmtRank(leader) },
        { label: relaxed ? 'Nearest fits' : 'Fit every condition', value: fullFits.toLocaleString('en-GB'), note: `of ${base.length.toLocaleString('en-GB')}` },
        rows.length > 1 ? { label: `${ordinal(rows.length)} on the list`, value: short(rows.at(-1).r), note: fmtRank(rows.at(-1)) } : null,
      ]),
      block.figure({
        type: 'ranked', fmt: blend ? 'score' : single && rankFields[0].metric.unit === '%' ? 'pct0' : rankFields[0].basic ? 'n0' : `n${Math.min(2, rankFields[0].metric?.dp ?? 1)}`,
        items: rows.map(x => ({ id: x.r.id, label: x.r.name, sub: subOf(x), value: x.v, display: fmtRank(x), href: playerPath(x.r, x.r.skey),
          extra: [...show.filter(f => !(single && f === rankFields[0])).map(f => [f.label, f.metric ? `${valueText(x, f)} · ${Math.round(pctOf(f, x.r) ?? 0)}th pct` : valueText(x, f)]), ['Minutes', x.r.min.toLocaleString('en-GB')]] })),
      }, {
        eyebrow: `Top ${rows.length}`, title: rankLabel, subtitle: scope,
        explain: {
          measure: blend ? `The average of each player’s percentile on ${list(rankFields.map(f => f.label.toLowerCase()))}, among the players in this question. 100 would be top on every one.` : (rankFields[0].metric?.definition ?? rankFields[0].label),
          population: `${scope}${condText}.`,
          limits: 'Per-90 rates for players with fewer minutes are noisier; the minutes filter keeps the smallest samples out.',
        },
      }),
      block.table({
        title: 'Every condition, player by player', subtitle: 'Exact values, with each player’s percentile among his peers in brackets.',
        columns: [{ key: 'rank', label: '#', align: 'right' }, { key: 'name', label: 'Player', link: 'href', subKey: 'sub' }, ...show.map(f => ({ key: f.key, label: f.label, align: 'right' }))],
        rows: rows.map((x, n) => ({ id: x.r.id, rank: n + 1, name: x.r.name, href: playerPath(x.r, x.r.skey), sub: subOf(x),
          ...Object.fromEntries(show.map(f => [f.key, f.metric ? `${valueText(x, f)} (${Math.round(pctOf(f, x.r) ?? 0)})` : valueText(x, f)])) })),
      }),
      !blend && rankFields[0].metric ? block.figure({
        type: 'beeswarm', fmt: 'z', axisLabel: `${rankFields[0].label}, against own league`,
        points: base.filter(r => r.z[rankFields[0].k] != null).map(r => ({ id: r.id, value: r.z[rankFields[0].k], name: r.name, sub: sub(r) })),
        highlight: rows.slice(0, 5).map(x => [x.r.id, { color: '#d28e05', label: short(x.r) }]),
      }, {
        eyebrow: 'The whole field', title: 'Everyone asked about, on one line', subtitle: 'Each dot is a player-season, by standard score in his own league-season. The top five are amber.',
        explain: { measure: `${rankFields[0].label} as a standard score against the league-season average.`, limits: 'Scores are capped at ±3 sd.' },
      }) : null,
    ].filter(Boolean),
    method: [
      'Players are filtered by season, league, position, age, club and minutes; each stat condition is then applied in turn.',
      blend ? 'The ranking averages each player’s percentile on the chosen stats.' : single ? 'Candidates are found by standard score, then ranked by the exact value from each player’s season file.' : 'Ranked by the exact season figure.',
    ],
    limits: ['League matches only.', `Players under ${min} minutes are left out.`],
    related: [`How has ${leader.r.name} developed?`, `Who was ${leader.r.name}’s closest statistical match?`, `Give me a breakdown of ${leader.r.name}`],
    source: SOURCE,
  }
}

const avg = xs => { const v = xs.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null }

function describeScope(p, season, min) {
  return [season ? season : 'any season', p.leagues?.length ? list(p.leagues.map(l => LEAGUE_SHORT[l])) : 'all five leagues', p.families?.length ? list(p.families.map(f => FAMILY_WORD[f])) : p.group ? POS_WORD[p.group] : null,
    p.minAge != null && p.maxAge != null ? `aged ${p.minAge}–${p.maxAge}` : p.maxAge != null ? `aged ${p.maxAge} or under` : p.minAge != null ? `aged ${p.minAge} or over` : null,
    p.clubs?.length ? list(p.clubs) : null, `${min}+ minutes`].filter(Boolean).join(', ')
}

function mix(rows) {
  if (rows.length < 4) return null
  const by = g => rows.filter(x => x.r.pos === g).length
  const leagues = [...new Set(rows.map(x => x.r.league))]
  return `The list holds ${list(['DEF', 'MID', 'FWD'].filter(by).map(g => plural(by(g), POS_WORD[g].slice(0, -1))))}, from ${leagues.length === 1 ? LEAGUE_SHORT[leagues[0]] : `${leagues.length} leagues`}.`
}

const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`

// Team report builders, over Team Lab's index (style scores, results, expected goals) and the
// per-club files (match-by-match series, raw values, league percentiles, squad minutes).

import { ordinal } from '../lab'
import { finishText, teamDims, teamPath, teamComparePath } from '../teams'
import { teamSim } from '../recruit'
import { LEAGUE_LEGEND, LEAGUE_SHORT, SOURCE, block, list, plural } from './common'

const label = r => `${r.name} ${r.season}`
const leagueOf = (teams, r) => teams.rows.filter(t => t.skey === r.skey)
const perMatch = (n, r) => r.p ? n / r.p : null
const complete = r => !r.current

/** A club's season: the one asked for, its peak (most points per match), or its latest complete one. */
export function pickTeamRow(teams, tid, { season = null, peak = false } = {}) {
  const rows = teams.byClub.get(tid) || []
  if (!rows.length) return { row: null }
  if (season) { const r = rows.find(x => x.season === season); if (r) return { row: r, exact: true } }
  if (peak) return { row: rows.filter(complete).sort((a, b) => b.ppm - a.ppm)[0] || rows.at(-1), peak: true }
  return { row: rows.filter(complete).at(-1) || rows.at(-1), exact: false }
}

const seasonOptions = (teams, tid) => (teams.byClub.get(tid) || []).map(r => ({ value: r.season, label: `${r.season} ${r.league}` })).reverse()
const pts = (gf, ga) => gf > ga ? 3 : gf === ga ? 1 : 0
const cumulative = series => { let s = 0; return series.map(m => (s += pts(m[3], m[4]))) }
const rolling = (vals, n) => vals.map((_, i) => i + 1 < n ? null : vals.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n)

/** Why did a team's results change between two seasons? */
export async function teamChangeReport(p, { teams, loaders }) {
  const all = teams.byClub.get(p.tid) || []
  if (!all.length) return null
  let A, B
  const assumptions = []
  if (p.seasons?.length >= 2) {
    A = all.find(r => r.season === p.seasons[0]); B = all.find(r => r.season === p.seasons[1])
    const missing = [[A, p.seasons[0]], [B, p.seasons[1]]].filter(([r]) => !r).map(([, s]) => s)
    if (missing.length) return { empty: `${all[0].name} has no ${list(missing)} season in our data (we have ${list(all.map(r => r.season))}).` }
  } else {
    const done = all.filter(complete)
    B = p.seasons?.[0] ? all.find(r => r.season === p.seasons[0]) : done.at(-1)
    if (!B) return { empty: `No ${p.seasons[0]} season for ${all[0].name}.` }
    A = all[all.indexOf(B) - 1]
    if (!A) return { empty: `${B.name}’s ${B.season} is their first season in our data, so there is nothing to compare it with.` }
    assumptions.push(`Compared ${A.season} with ${B.season}${p.seasons?.[0] ? '' : ', the two most recent complete seasons'}.`)
  }
  if (A.start > B.start) [A, B] = [B, A]
  const club = await loaders.club(p.tid)
  const sA = club?.seasons.find(s => s.id === A.id), sB = club?.seasons.find(s => s.id === B.id)
  const dPPM = B.ppm - A.ppm
  const gfA = perMatch(A.gf, A), gfB = perMatch(B.gf, B), gaA = perMatch(A.ga, A), gaB = perMatch(B.ga, B)
  const xg = r => r.luck?.xgN ? { f: r.luck.xg / r.luck.xgN, a: r.luck.xga / r.luck.xgN, gf: r.luck.xgGf / r.luck.xgN, ga: r.luck.xgGa / r.luck.xgN } : null
  const xA = xg(A), xB = xg(B)
  const parts = []
  if (Math.abs(gfB - gfA) >= 0.1) parts.push({ size: Math.abs(gfB - gfA), text: `Scoring ${gfB > gfA ? 'rose' : 'fell'} from ${gfA.toFixed(2)} to ${gfB.toFixed(2)} goals a match.` })
  if (Math.abs(gaB - gaA) >= 0.1) parts.push({ size: Math.abs(gaB - gaA), text: `Conceding ${gaB > gaA ? 'rose' : 'fell'} from ${gaA.toFixed(2)} to ${gaB.toFixed(2)} a match.` })
  if (xA && xB) {
    const under = x => x.gf - x.f
    parts.push({ size: Math.abs(xB.f - xA.f), text: `Chances created (expected goals) went from ${xA.f.toFixed(2)} to ${xB.f.toFixed(2)} a match, and chances allowed from ${xA.a.toFixed(2)} to ${xB.a.toFixed(2)}.` })
    const lA = under(xA), lB = under(xB)
    if (Math.abs(lB - lA) >= 0.15) parts.push({ size: Math.abs(lB - lA), text: `Finishing swung: they scored ${lA >= 0 ? `${lA.toFixed(2)} more` : `${(-lA).toFixed(2)} fewer`} than expected per match in ${A.season}, and ${lB >= 0 ? `${lB.toFixed(2)} more` : `${(-lB).toFixed(2)} fewer`} in ${B.season}.` })
  }
  const shift = teams.dims.map((d, k) => ({ d, delta: (B.dims?.[k] ?? 0) - (A.dims?.[k] ?? 0) })).filter(x => Number.isFinite(x.delta)).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  // Squad turnover: who played the minutes each season.
  const mins = s => new Map((s?.squad || []).map(q => [q[0], { name: q[1], min: q[3], goals: q[6], pos: q[2] }]))
  const mA = mins(sA), mB = mins(sB)
  const left = [...mA.entries()].filter(([pid, x]) => !mB.has(pid) && x.min >= 900).sort((a, b) => b[1].min - a[1].min)
  const came = [...mB.entries()].filter(([pid, x]) => !mA.has(pid) && x.min >= 900).sort((a, b) => b[1].min - a[1].min)
  const pctRows = sA && sB ? teams.metrics.map((m, k) => ({ key: m.key, label: m.label, before: sA.pct[k], after: sB.pct[k], better: null })).filter(r => r.before != null && r.after != null).sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before)).slice(0, 10) : []
  const series = s => (s?.series || [])
  const cumA = cumulative(series(sA)), cumB = cumulative(series(sB))
  const n = Math.max(cumA.length, cumB.length)
  const headline = `${B.name} took ${Math.abs(dPPM).toFixed(2)} ${dPPM >= 0 ? 'more' : 'fewer'} points a match in ${B.season} than in ${A.season}`
  const main = parts.sort((a, b) => b.size - a.size)
  return {
    eyebrow: 'What changed',
    headline,
    dek: `${A.season}: ${finishText(A, ordinal)}, ${A.ppm.toFixed(2)} points a match. ${B.season}: ${finishText(B, ordinal)}, ${B.ppm.toFixed(2)}. ${main[0]?.text ?? ''}`,
    assumptions: [...assumptions, B.current ? `${B.season} is still in progress (${B.p} matches).` : null, A.league !== B.league ? `The seasons are in different leagues (${LEAGUE_SHORT[A.league]}, ${LEAGUE_SHORT[B.league]}).` : null].filter(Boolean),
    confidence: { level: xA && xB ? 'medium' : 'low', text: xA && xB ? 'Results, chances and style all come from match data. They show what changed, not every reason why: injuries, fixtures and coaching aren’t in the data.' : `Expected goals start in ${teams.xgFrom}/${String((teams.xgFrom + 1) % 100).padStart(2, '0')} in our data, so chance quality can’t be compared for these seasons.` },
    blocks: [
      block.stats([
        { label: 'Points per match', value: `${A.ppm.toFixed(2)} → ${B.ppm.toFixed(2)}`, note: `${dPPM >= 0 ? '+' : '−'}${Math.abs(dPPM).toFixed(2)}` },
        { label: 'Goals for / match', value: `${gfA.toFixed(2)} → ${gfB.toFixed(2)}` },
        { label: 'Goals against / match', value: `${gaA.toFixed(2)} → ${gaB.toFixed(2)}` },
        { label: 'Finish', value: `${ordinal(A.pos)} → ${ordinal(B.pos)}`, note: B.current ? 'so far' : null },
      ]),
      block.findings([
        ...main.slice(0, 4).map(x => x.text),
        shift[0] && Math.abs(shift[0].delta) >= 0.3 && `Style: the biggest shift was ${shift[0].d.label.toLowerCase()} (${shift[0].delta > 0 ? 'up' : 'down'} ${Math.abs(shift[0].delta).toFixed(1)} sd${shift[1] && Math.abs(shift[1].delta) >= 0.3 ? `), then ${shift[1].d.label.toLowerCase()} (${shift[1].delta > 0 ? 'up' : 'down'} ${Math.abs(shift[1].delta).toFixed(1)} sd)` : ')'}.`,
        left.length ? `Regulars who left (900+ minutes in ${A.season}, none in ${B.season}): ${list(left.slice(0, 4).map(([, x]) => x.name))}.` : null,
        came.length ? `New regulars in ${B.season}: ${list(came.slice(0, 4).map(([, x]) => x.name))}.` : null,
      ]),
      n > 1 && block.figure({ type: 'trajectory', series: [{ key: 'b', label: B.season, short: B.season.slice(2), points: cumB.map((y, i) => ({ x: i + 1, y })) }, { key: 'a', label: A.season, short: A.season.slice(2), points: cumA.map((y, i) => ({ x: i + 1, y })), color: '#8c89a3', dashed: true }], yFmt: 'n0', yLabel: 'points' }, {
        eyebrow: 'The race', title: 'Points accumulated, match by match', subtitle: `${B.season} in purple, ${A.season} dashed. A steeper line means a better run.`,
        explain: { measure: 'Three points for a win, one for a draw, summed after every league match.', reading: 'Where the purple line pulls above the dashed one, this season is ahead of last at the same point.', limits: 'Fixture order differs between seasons.' },
      }),
      pctRows.length && block.figure({ type: 'dumbbell', rows: pctRows, names: [A.season, B.season], domain: [0, 100], fmt: 'n0', axisLabel: 'percentile in league' }, {
        eyebrow: 'Style', title: 'The ten biggest moves in playing style', subtitle: 'Percentile within each season’s league. Grey: ' + A.season + '. Purple: ' + B.season + '.',
        explain: { measure: 'Team Lab’s style metrics, each as a percentile among that season’s league teams.', reading: 'The longer the line, the bigger the change in where the team ranked.', limits: 'Percentiles depend on the rest of the league as well as on the team.' },
      }),
      xA && xB && block.figure({ type: 'ranked', items: [
        { id: 'gfA', label: `Goals for, ${A.season}`, value: xA.gf, display: xA.gf.toFixed(2), color: '#8c89a3', extra: [['Expected', xA.f.toFixed(2)]] },
        { id: 'xgA', label: `Expected goals, ${A.season}`, value: xA.f, display: xA.f.toFixed(2), color: '#8c89a3', dim: true },
        { id: 'gfB', label: `Goals for, ${B.season}`, value: xB.gf, display: xB.gf.toFixed(2), extra: [['Expected', xB.f.toFixed(2)]] },
        { id: 'xgB', label: `Expected goals, ${B.season}`, value: xB.f, display: xB.f.toFixed(2), dim: true },
        { id: 'gaA', label: `Conceded, ${A.season}`, value: xA.ga, display: xA.ga.toFixed(2), color: '#8c89a3' },
        { id: 'xgaA', label: `Expected against, ${A.season}`, value: xA.a, display: xA.a.toFixed(2), color: '#8c89a3', dim: true },
        { id: 'gaB', label: `Conceded, ${B.season}`, value: xB.ga, display: xB.ga.toFixed(2), color: '#e76624' },
        { id: 'xgaB', label: `Expected against, ${B.season}`, value: xB.a, display: xB.a.toFixed(2), color: '#e76624', dim: true },
      ], fmt: 'n2', unit: 'per match', numbered: false }, {
        eyebrow: 'Finishing and chances', title: 'Goals against expected goals, per match', subtitle: 'Solid bars: actual goals. Faded bars: expected goals over the same matches.',
        explain: { measure: 'Expected goals (xG) value every shot by its chance of scoring. A gap between goals and xG is finishing, goalkeeping or luck.', limits: 'xG is a model; over one season, gaps of 0.2 a match or so are common.' },
      }),
      (left.length || came.length) && block.table({ title: 'Squad turnover', subtitle: 'Players with 900+ league minutes in one season and none in the other.', columns: [{ key: 'dir', label: '' }, { key: 'name', label: 'Player', link: 'href' }, { key: 'min', label: 'Minutes', align: 'right' }, { key: 'goals', label: 'Goals', align: 'right' }],
        rows: [...left.slice(0, 6).map(([pid, x]) => ({ id: `o${pid}`, dir: `Left after ${A.season}`, name: x.name, min: x.min.toLocaleString('en-GB'), goals: x.goals, href: `/scout-lab/players/${pid}` })),
          ...came.slice(0, 6).map(([pid, x]) => ({ id: `i${pid}`, dir: `New in ${B.season}`, name: x.name, min: x.min.toLocaleString('en-GB'), goals: x.goals, href: `/scout-lab/players/${pid}` }))] }),
    ].filter(Boolean),
    method: ['Results and expected goals come from league match data; style percentiles from Team Lab, within each season’s league.'],
    limits: ['Injuries, managerial changes and fixtures aren’t in the data, so they can’t be credited or blamed here.'],
    related: [`Why did ${B.name} start ${B.season} well but struggle later?`, `How do ${B.name} play?`, `Which teams play most like ${B.name} ${B.season}?`, `Who should ${B.name} sign?`],
    links: [{ label: `${B.name} in Team Lab`, to: teamPath(B, B.skey) }, { label: 'Compare the two seasons side by side', to: teamComparePath(A.id, B.id) }],
    controls: [
      { key: 'seasonA', label: 'From', value: A.season, options: seasonOptions(teams, p.tid) },
      { key: 'seasonB', label: 'To', value: B.season, options: seasonOptions(teams, p.tid) },
    ],
    source: SOURCE,
  }
}

/** Start versus finish of one season: first half of matches against the second. */
export async function teamHalvesReport(p, { teams, loaders }) {
  const all = teams.byClub.get(p.tid) || []
  if (!all.length) return null
  const club = await loaders.club(p.tid)
  const assumptions = []
  let R = p.seasons?.[0] ? all.find(r => r.season === p.seasons[0]) : null
  if (p.seasons?.[0] && !R) return { empty: `No ${p.seasons[0]} season for ${all[0].name} in our data.` }
  if (!R) {
    // The most recent season where the start was clearly better than the rest.
    const scored = all.map(r => {
      const s = club?.seasons.find(x => x.id === r.id)?.series || []
      const h = Math.floor(s.length / 2)
      if (s.length < 10) return null
      const ppm = arr => arr.reduce((t, m) => t + pts(m[3], m[4]), 0) / arr.length
      return { r, drop: ppm(s.slice(0, h)) - ppm(s.slice(h)) }
    }).filter(Boolean)
    const pick = scored.filter(x => x.drop >= 0.3).at(-1) || scored.at(-1)
    R = pick?.r
    if (!R) return { empty: 'Not enough matches to split a season.' }
    assumptions.push(pick.drop >= 0.3 ? `No season named: used ${R.season}, the most recent season in which ${R.name}’s points rate fell clearly after the first half.` : `No season named: used ${R.season}. ${R.name} didn’t clearly fade in any season in our data.`)
  }
  const series = club?.seasons.find(x => x.id === R.id)?.series || []
  if (series.length < 8) return { empty: `Only ${series.length} matches of ${R.season} are in the data: too few to split.` }
  const h = Math.floor(series.length / 2)
  const first = series.slice(0, h), second = series.slice(h)
  const avg = (arr, f) => { const v = arr.map(f).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
  const stat = arr => ({ ppm: avg(arr, m => pts(m[3], m[4])), gf: avg(arr, m => m[3]), ga: avg(arr, m => m[4]), xg: avg(arr, m => m[9]), xga: avg(arr, m => m[10]), poss: avg(arr, m => m[6]), shots: avg(arr, m => m[7]), shotsAg: avg(arr, m => m[8]) })
  const F = stat(first), S = stat(second)
  const roll = rolling(series.map(m => pts(m[3], m[4])), 6)
  const xgRoll = rolling(series.map(m => m[9] ?? NaN), 6).map(v => Number.isFinite(v) ? v : null)
  const xgaRoll = rolling(series.map(m => m[10] ?? NaN), 6).map(v => Number.isFinite(v) ? v : null)
  const f2 = v => v == null ? 'n/a' : v.toFixed(2)
  const lines = []
  const dp = S.ppm - F.ppm
  if (F.xg != null && S.xg != null) {
    const createdDrop = F.xg - S.xg, allowedRise = S.xga - F.xga
    const finF = F.gf - F.xg, finS = S.gf - S.xg, saveF = F.xga - F.ga, saveS = S.xga - S.ga
    lines.push(`Chances: expected goals for went from ${f2(F.xg)} to ${f2(S.xg)} a match; against, from ${f2(F.xga)} to ${f2(S.xga)}.`)
    if (Math.abs(finS - finF) >= 0.2) lines.push(`Finishing: ${finF >= 0 ? `${f2(finF)} goals a match above` : `${f2(-finF)} below`} expected before the halfway point, ${finS >= 0 ? `${f2(finS)} above` : `${f2(-finS)} below`} after.`)
    if (Math.abs(saveS - saveF) >= 0.2) lines.push(`At the other end: they conceded ${saveF >= 0 ? `${f2(saveF)} fewer` : `${f2(-saveF)} more`} than expected per match in the first half, ${saveS >= 0 ? `${f2(saveS)} fewer` : `${f2(-saveS)} more`} in the second.`)
    const underlying = createdDrop + allowedRise
    lines.unshift(dp < -0.2 ? (underlying > 0.3 ? 'The underlying numbers fell too: fewer and poorer chances created, or more allowed. The decline was real, not just luck.' : 'The underlying numbers barely moved: most of the drop came from finishing and goalkeeping swings, which tend not to last.') : dp > 0.2 ? 'They improved after the halfway point.' : 'Results were similar in both halves.')
  } else lines.push('No expected-goals data for this season, so chance quality can’t be split.')
  return {
    eyebrow: 'Start and finish',
    headline: dp < -0.2 ? `${R.name} took ${Math.abs(dp).toFixed(2)} fewer points a match after the first ${h} games of ${R.season}` : dp > 0.2 ? `${R.name} got stronger as ${R.season} went on` : `${R.name}’s ${R.season}: no real fade`,
    dek: `First ${h} matches: ${F.ppm.toFixed(2)} points a match, ${f2(F.gf)} scored and ${f2(F.ga)} conceded. Remaining ${second.length}: ${S.ppm.toFixed(2)} points, ${f2(S.gf)} and ${f2(S.ga)}.`,
    assumptions: [...assumptions, `“Start” and “later” are the first and second halves of the ${series.length} league matches in our data.`, R.current ? `${R.season} is still being played, so “later” means the most recent matches.` : null].filter(Boolean),
    confidence: { level: F.xg != null ? 'medium' : 'low', text: `Each half is ${h} or so matches: enough to see a pattern, not to prove one. Injuries and fixture difficulty aren’t in the data.` },
    blocks: [
      block.stats([{ label: 'Points / match', value: `${F.ppm.toFixed(2)} → ${S.ppm.toFixed(2)}` }, { label: 'xG for / match', value: `${f2(F.xg)} → ${f2(S.xg)}` }, { label: 'xG against / match', value: `${f2(F.xga)} → ${f2(S.xga)}` }, { label: 'Possession', value: `${F.poss?.toFixed(1) ?? 'n/a'}% → ${S.poss?.toFixed(1) ?? 'n/a'}%` }]),
      block.findings(lines),
      block.figure({ type: 'trajectory', series: [{ key: 'pts', label: 'Points per match (last 6)', points: roll.map((y, i) => ({ x: i + 1, y, note: series[i] ? `${series[i][3]}–${series[i][4]}` : '' })) }], annotations: [{ x: h + 0.5, label: 'halfway' }], yFmt: 'n1', band: { lo: 0, hi: 1, label: 'relegation form' }, yLabel: 'points per match, rolling six' }, {
        eyebrow: 'Form', title: 'Rolling points per match over six games', subtitle: `${R.name}, ${R.season}. The first value appears after six matches.`,
        explain: { measure: 'Average points over the latest six league matches.', reading: 'Below 1 point a match is relegation form; above 2 is title form.', limits: 'Six-match form is noisy by design.' },
      }),
      xgRoll.some(v => v != null) && block.figure({ type: 'trajectory', series: [{ key: 'xg', label: 'xG for', points: xgRoll.map((y, i) => ({ x: i + 1, y })) }, { key: 'xga', label: 'xG against', points: xgaRoll.map((y, i) => ({ x: i + 1, y })), color: '#e76624' }], annotations: [{ x: h + 0.5, label: 'halfway' }], yFmt: 'n1', yLabel: 'expected goals per match, rolling six' }, {
        eyebrow: 'Underlying performance', title: 'Chances created and allowed', subtitle: 'Rolling six-match expected goals. Purple: for. Orange: against.',
        explain: { measure: 'Expected goals: the summed scoring chance of each shot.', reading: 'When the purple line sinks towards the orange one, the team is creating less relative to what it allows.', limits: 'Expected goals cover matches where the provider recorded them.' },
      }),
    ].filter(Boolean),
    method: ['Match-by-match results, possession, shots and expected goals from the league data, split at the season’s halfway match.'],
    limits: ['Not in the data: injuries, suspensions, fixture difficulty, managerial changes.'],
    related: [all[all.indexOf(R) - 1] ? `Why has ${R.name}’s performance changed between ${all[all.indexOf(R) - 1].season} and ${R.season}?` : `Which teams play most like ${R.name} ${R.season}?`, `How do ${R.name} play?`],
    links: [{ label: `${R.name} ${R.season} in Team Lab`, to: teamPath(R, R.skey) }],
    controls: [{ key: 'seasons', label: 'Season', value: R.season, options: seasonOptions(teams, p.tid) }],
    source: SOURCE,
  }
}

/** How a team plays, and where its goals come from. */
export async function teamStyleReport(p, { teams, loaders }) {
  const { row: R, exact } = pickTeamRow(teams, p.tid, { season: p.seasons?.[0], peak: p.peak })
  if (!R) return null
  const club = await loaders.club(p.tid)
  const s = club?.seasons.find(x => x.id === R.id)
  const league = leagueOf(teams, R)
  const dims = teamDims(R.z, teams.metrics, teams.dims)
  const strong = teams.dims.map((d, k) => ({ d, v: dims[k] })).filter(x => x.v != null).sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
  const pop = teams.rows.filter(t => t.start === R.start)
  const keys = teams.metrics.map((m, k) => ({ m, k, z: R.z[k] })).filter(x => x.z != null).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 9)
  const squad = (s?.squad || []).map(q => ({ pid: q[0], name: q[1], pos: q[2], min: q[3], goals: q[6] })).filter(q => q.goals > 0).sort((a, b) => b.goals - a.goals)
  const total = squad.reduce((t, q) => t + q.goals, 0)
  const byPos = ['F', 'M', 'D'].map(k => ({ k, g: squad.filter(q => q.pos === k).reduce((t, q) => t + q.goals, 0) }))
  const POSN = { F: 'forwards', M: 'midfielders', D: 'defenders' }
  const rankGF = league.slice().sort((a, b) => b.gf / b.p - a.gf / a.p).findIndex(t => t.id === R.id) + 1
  const lgGF = league.reduce((t, x) => t + x.gf / x.p, 0) / league.length
  const shots = p.scoring ? await loaders.shots?.(R.skey, R.tid).catch(() => null) : null
  const top = squad[0]
  const noNine = p.noNine
  const fBlock = []
  if (p.scoring || noNine) {
    fBlock.push(`${R.gf} league goals in ${R.p} matches: ${(R.gf / R.p).toFixed(2)} a match, ${ordinal(rankGF)} of ${league.length} in ${LEAGUE_SHORT[R.league]} (league average ${lgGF.toFixed(2)}).`)
    if (total) fBlock.push(`Spread: ${top.name} scored ${top.goals} (${Math.round((top.goals / total) * 100)}% of the goals by named scorers); ${squad.filter(q => q.goals >= 5).length} players reached five.`)
    if (total) fBlock.push(`By listed position: ${list(byPos.filter(x => x.g).map(x => `${POSN[x.k]} ${x.g} (${Math.round((x.g / total) * 100)}%)`))}.`)
    if (R.luck?.xgN) fBlock.push(`Expected goals: ${R.luck.xg.toFixed(1)} over ${R.luck.xgN} matches against ${R.luck.xgGf} scored, so finishing ${R.luck.xgGf - R.luck.xg >= 0 ? `added ${(R.luck.xgGf - R.luck.xg).toFixed(1)}` : `cost ${(R.luck.xg - R.luck.xgGf).toFixed(1)}`} goals.`)
  }
  return {
    eyebrow: p.scoring || noNine ? 'Where the goals come from' : 'Playing style',
    headline: p.scoring || noNine ? `${R.name} ${R.season}: ${(R.gf / R.p).toFixed(2)} goals a match${total ? `, ${Math.round(((total - (byPos[0].g)) / total) * 100)}% from outside the forward line` : ''}` : `${R.name} ${R.season}: ${strong[0].v > 0 ? 'high' : 'low'} on ${strong[0].d.label.toLowerCase()}, ${strong[1].v > 0 ? 'high' : 'low'} on ${strong[1].d.label.toLowerCase()}`,
    dek: p.scoring || noNine ? `${R.name} finished ${finishText(R, ordinal)} with ${R.gf} goals. Here is how they were made: chance volume and quality, who scored, and from where.` : `${R.name}’s ${R.season} on Team Lab’s six style dimensions, each against the other teams in ${LEAGUE_SHORT[R.league]} that season. ${strong[0].d.blurb}.`,
    assumptions: [exact ? null : p.peak ? `“Peak” read as ${R.season}, ${R.name}’s best points-per-match season in our data (${R.ppm.toFixed(2)}).` : `Used ${R.season}, the latest complete season.`,
      noNine ? 'Our data lists positions as forward, midfielder or defender; it can’t say whether a forward played as a traditional number 9.' : null].filter(Boolean),
    confidence: { level: 'medium', text: 'Style scores are relative to the same season’s league. They describe what the team did with and without the ball, not the instructions behind it.' },
    blocks: [
      block.stats([{ label: 'Finish', value: ordinal(R.pos), note: `of ${R.teams}${R.current ? ' so far' : ''}` }, { label: 'Goals / match', value: (R.gf / R.p).toFixed(2), note: `${ordinal(rankGF)} in league` }, { label: 'Conceded / match', value: (R.ga / R.p).toFixed(2) }, R.shotShare != null && { label: 'Share of shots', value: `${R.shotShare.toFixed(0)}%` }]),
      block.findings(fBlock.length ? fBlock : strong.slice(0, 3).map(x => `${x.d.label}: ${x.v > 0 ? 'above' : 'below'} the league (${x.v > 0 ? '+' : '−'}${Math.abs(x.v).toFixed(1)} sd). ${x.d.blurb}.`)),
      total > 0 && (p.scoring || noNine) && block.figure({ type: 'ranked', items: squad.slice(0, 12).map(q => ({ id: q.pid, label: q.name, value: q.goals, display: String(q.goals), color: q.pos === 'F' ? '#a78bfa' : q.pos === 'M' ? '#338ced' : '#00a888', href: `/scout-lab/players/${q.pid}`, extra: [['Position', POSN[q.pos]?.slice(0, -1) ?? '–'], ['Minutes', q.min.toLocaleString('en-GB')]] })), fmt: 'n0' }, {
        eyebrow: 'Scorers', title: 'League goals by player', subtitle: 'Purple: forwards. Blue: midfielders. Teal: defenders (as listed by the data provider).',
        legend: [{ label: 'Forward', color: '#a78bfa' }, { label: 'Midfielder', color: '#338ced' }, { label: 'Defender', color: '#00a888' }],
        explain: { measure: 'League goals, from each player’s season record for this club.', limits: 'Positions are the provider’s broad listing; own goals aren’t credited to anyone.' },
      }),
      shots?.for?.length > 0 && block.figure({ type: 'shotmap', shots: shots.for, name: label(R), dense: true }, {
        eyebrow: 'Shot map', title: `Every ${R.name} shot, ${R.season}`, subtitle: 'Green: goals. Bigger dot: better chance (xG), where the provider has it.',
        explain: { measure: 'Shot locations from match event data.', limits: 'Location isn’t everything: the pass before and the defenders in the way aren’t shown.' },
      }),
      block.figure({ type: 'fingerprint', dims: teams.dims, a: dims, names: [label(R)] }, {
        eyebrow: 'Style fingerprint', title: 'Six dimensions of style', subtitle: `Against every team in ${LEAGUE_SHORT[R.league]} ${R.season}. Dashed ring: league average.`, explain: { measure: 'Each spoke is a style dimension: the average standard score of its stats within the team’s own league-season.', population: 'Every team in the same league and season.', reading: 'Further out means more of that trait than the league average (the dashed ring). Shape matters more than size.', limits: 'Style, not quality: two very different teams can share a shape. Different leagues are compared on their own terms.' },
      }),
      block.figure({ type: 'distRows', names: [R.name], rows: keys.map(({ m, k }) => ({ key: m.key, label: m.label, values: pop.map(t => t.z[k]).filter(v => v != null), a: R.z[k], fmt: 'z', invert: m.invert })) }, {
        eyebrow: 'Most distinctive', title: 'Where they sit among every team that season', subtitle: `${pop.length} team-seasons across the five leagues in ${R.season}.`,
        explain: { measure: 'Standard scores against the team’s own league-season.', reading: 'Percentile on the right; grey is everyone else.' },
      }),
    ].filter(Boolean),
    method: ['Team Lab style metrics from league match data; goals from player season records.'],
    limits: ['Positions are broad (forward, midfielder, defender).'],
    related: [`Which teams play most like ${R.name} ${R.season}?`, `Why has ${R.name}’s performance changed between ${(teams.byClub.get(R.tid) || []).find(x => x.start === R.start - 1)?.season ?? R.season} and ${R.season}?`, `Who should ${R.name} sign?`],
    links: [{ label: `${R.name} in Team Lab`, to: teamPath(R, R.skey) }],
    controls: [{ key: 'seasons', label: 'Season', value: R.season, options: seasonOptions(teams, p.tid) }],
    source: SOURCE,
  }
}

/** Teams that play most like a given team-season. */
export async function teamSimilarReport(p, { teams }) {
  const { row: R, exact, peak } = pickTeamRow(teams, p.tid, { season: p.seasons?.[0], peak: p.peak })
  if (!R) return null
  const pool = teams.rows.filter(t => t.tid !== R.tid && t.z.some(v => v != null) && (!p.leagues?.length || p.leagues.includes(t.league)) && (!p.otherSeasons || t.start !== R.start))
  const ranked = pool.map(t => ({ t, s: teamSim(teams, R, t) })).filter(x => x.s != null).sort((a, b) => b.s - a.s)
  if (!ranked.length) return { empty: 'No other team-seasons with style data to compare.' }
  const top = ranked[0]
  const dR = teamDims(R.z, teams.metrics, teams.dims), dT = teamDims(top.t.z, teams.metrics, teams.dims)
  const allD = teams.rows.map(t => teamDims(t.z, teams.metrics, teams.dims))
  const pctD = v => teams.dims.map((_, k) => { const col = allD.map(x => x[k]).filter(x => x != null).sort((a, b) => a - b); return v[k] == null ? null : 100 * col.filter(x => x < v[k]).length / col.length })
  const withXY = teams.rows.filter(t => t.xy)
  return {
    eyebrow: 'Team similarity',
    headline: `${label(top.t)} played most like ${label(R)}`,
    dek: `Of ${plural(ranked.length, 'team-season')} with style data, ${label(top.t)} (${finishText(top.t, ordinal)}) is closest to ${label(R)} across Team Lab’s style metrics, with a similarity of ${Math.round(top.s)} out of 100.`,
    assumptions: [peak ? `“Peak” read as ${R.season}, ${R.name}’s best points-per-match season in our data (${R.ppm.toFixed(2)}, ${finishText(R, ordinal)}).${R.league !== 'PL' ? ` Our ${LEAGUE_SHORT[R.league]} coverage starts in 2020/21, so earlier eras aren’t included.` : ' Our Premier League team data starts in 2014/15.'}` : exact ? null : `Used ${R.season}, ${R.name}’s latest complete season.`, R.start < teams.xgFrom ? `Style data before ${teams.xgFrom}/${String((teams.xgFrom + 1) % 100).padStart(2, '0')} is partial; seasons with fewer metrics are compared on the metrics they share.` : null].filter(Boolean),
    confidence: { level: top.s >= 50 ? 'medium' : 'low', text: top.s >= 50 ? 'A close stylistic match on the metrics both seasons have.' : 'Even the closest is only loosely similar: this was a distinctive style.' },
    blocks: [
      block.stats([{ label: 'Closest', value: top.t.name, note: top.t.season }, { label: 'Similarity', value: Math.round(top.s), note: '0 = random pair, 100 = identical' }, { label: 'Compared', value: ranked.length, note: 'team-seasons' }]),
      block.findings([`Next closest: ${list(ranked.slice(1, 4).map(x => `${label(x.t)} (${Math.round(x.s)})`))}.`, `${R.name}’s defining traits: ${list(teams.dims.map((d, k) => ({ d, v: dR[k] })).filter(x => x.v != null).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 2).map(x => `${x.v > 0 ? 'high' : 'low'} ${x.d.label.toLowerCase()}`))}.`]),
      block.figure({ type: 'ranked', items: ranked.slice(0, 10).map(x => ({ id: x.t.id, label: label(x.t), sub: `${finishText(x.t, ordinal)} · ${LEAGUE_SHORT[x.t.league]}`, value: x.s, display: String(Math.round(x.s)), href: teamPath(x.t, x.t.skey) })), fmt: 'n0', max: 100 }, {
        eyebrow: 'Ranked', title: `Closest styles to ${label(R)}`, subtitle: 'Similarity across Team Lab’s style metrics, each against its own league-season.',
        explain: { measure: 'One minus the weighted average gap between standard scores, scaled so two random teams score 0.', limits: 'Similar style, not similar quality.' },
      }),
      withXY.length > 0 && R.xy && block.figure({ type: 'stylemap', points: withXY.map(t => ({ id: t.id, xy: t.xy, name: t.name, season: t.season, short: `${t.name.split(' ').slice(-1)[0]} ${t.season.slice(2)}`, sub: finishText(t, ordinal), league: t.league })), axes: teams.pca.axes, selected: R.id, links: ranked.slice(0, 6).map(x => x.t.id).filter(id => teams.byId.get(id)?.xy), labels: [R.id, ...ranked.slice(0, 4).map(x => x.t.id)] }, {
        eyebrow: 'Style map', title: 'Every team-season on two style axes', legend: LEAGUE_LEGEND, subtitle: 'Lines join the reference to its six closest matches.',
        explain: { measure: `The two main directions of variation in the six style dimensions (they explain ${Math.round((teams.pca.variance[0] + teams.pca.variance[1]) * 100)}% of it).`, limits: 'A flat summary: the ranking uses every metric, so a close match can sit a little apart on the map.' },
      }),
      block.figure({ type: 'parallel', axes: teams.dims.map(d => ({ key: d.key, label: d.label, short: d.label.split(' ')[0] })), players: [R, ...ranked.slice(0, 4).map(x => x.t)].map(t => ({ id: t.id, label: label(t), values: pctD(teamDims(t.z, teams.metrics, teams.dims)) })) }, {
        eyebrow: 'Side by side', title: 'The style dimensions, as percentiles of every team-season', subtitle: 'The reference is purple.',
        explain: { units: 'Percentile among all team-seasons in the data.' },
      }),
      block.figure({ type: 'fingerprint', dims: teams.dims, a: dR, b: dT, names: [label(R), label(top.t)] }, { eyebrow: 'Fingerprints', title: `${label(R)} and ${label(top.t)}`, subtitle: 'Purple: reference. Amber: closest match.', explain: { measure: 'Each spoke is a style dimension: the average standard score of its stats within the team’s own league-season.', population: 'Every team in the same league and season.', reading: 'Further out means more of that trait than the league average (the dashed ring). Shape matters more than size.', limits: 'Style, not quality: two very different teams can share a shape. Different leagues are compared on their own terms.' } }),
    ].filter(Boolean),
    method: ['Style similarity uses Team Lab’s weighted style metrics, each a standard score within its league-season.'],
    limits: ['The Premier League goes back to 2014/15 in Team Lab with partial style data; other leagues start in 2020/21.'],
    related: [`How do ${top.t.name} play?`, `Which teams have the most unusual playing styles?`],
    links: [{ label: 'Compare the two in Team Lab', to: teamComparePath(R.id, top.t.id) }],
    controls: [{ key: 'seasons', label: 'Season', value: R.season, options: seasonOptions(teams, p.tid) }, { key: 'leagues', label: 'Matches from', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five leagues' }, ...Object.entries(LEAGUE_SHORT).map(([value, l]) => ({ value, label: l }))] }],
    source: SOURCE,
  }
}

/** The most unusual playing styles (precomputed: average gap to the five closest team-seasons). */
export async function teamsUnusualReport(p, { teams }) {
  const rows = teams.rows.filter(t => t.unusual != null && (!p.seasons?.length || p.seasons.some(s => s === t.season)) && (!p.leagues?.length || p.leagues.includes(t.league)))
  if (!rows.length) return { empty: 'No team-seasons with full style data fit those filters.' }
  const ranked = rows.slice().sort((a, b) => b.unusual - a.unusual)
  const top = ranked[0]
  const med = ranked[Math.floor(ranked.length / 2)].unusual
  const dims = t => teamDims(t.z, teams.metrics, teams.dims)
  const traits = t => teams.dims.map((d, k) => ({ d, v: dims(t)[k] })).filter(x => x.v != null).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 2)
  const nn = top.nn?.[0] ? teams.rows[top.nn[0][0]] : null
  const withXY = teams.rows.filter(t => t.xy)
  return {
    eyebrow: 'Unusual styles',
    headline: `${label(top)} had the most unusual playing style${p.seasons?.length ? '' : ' in our data'}`,
    dek: `Measured by the average style gap to their five closest team-seasons: ${top.unusual.toFixed(2)}, against a median of ${med.toFixed(2)} across ${plural(ranked.length, 'team-season')}. What made them different: ${list(traits(top).map(x => `${x.v > 0 ? 'very high' : 'very low'} ${x.d.label.toLowerCase()}`))}.`,
    assumptions: [p.seasons?.length ? null : 'No season named: every team-season with full style data is included.'].filter(Boolean),
    confidence: { level: 'medium', text: 'Unusual means far from other teams’ style, not good or bad.' },
    blocks: [
      block.stats([{ label: 'Most unusual', value: top.name, note: top.season }, { label: 'Gap to five closest', value: top.unusual.toFixed(2) }, { label: 'Median team', value: med.toFixed(2) }, { label: 'Compared', value: ranked.length, note: 'team-seasons' }]),
      block.findings(ranked.slice(0, 4).map(t => `${label(t)} (${finishText(t, ordinal)}): ${list(traits(t).map(x => `${x.v > 0 ? 'high' : 'low'} ${x.d.label.toLowerCase()} (${x.v > 0 ? '+' : '−'}${Math.abs(x.v).toFixed(1)} sd)`))}.`)),
      block.figure({ type: 'ranked', items: ranked.slice(0, 12).map(t => ({ id: t.id, label: label(t), sub: `${finishText(t, ordinal)} · ${LEAGUE_SHORT[t.league]}`, value: t.unusual, display: t.unusual.toFixed(2), href: teamPath(t, t.skey), extra: traits(t).map(x => [x.d.label, `${x.v > 0 ? '+' : '−'}${Math.abs(x.v).toFixed(1)} sd`]) })), fmt: 'n2', reference: med, referenceLabel: 'median' }, {
        eyebrow: 'Ranked', title: 'Average style gap to the five closest team-seasons', subtitle: 'Longer bar: fewer teams have played like this.',
        explain: { measure: 'For each team-season, the weighted average gap between its style metrics and those of its five closest team-seasons (Team Lab).', limits: 'Seasons with partial style data are excluded.' },
      }),
      withXY.length > 0 && block.figure({ type: 'stylemap', points: withXY.map(t => ({ id: t.id, xy: t.xy, name: t.name, season: t.season, short: `${t.name.split(' ').slice(-1)[0]} ${t.season.slice(2)}`, sub: finishText(t, ordinal), league: t.league })), axes: teams.pca.axes, marked: ranked.slice(0, 8).map(t => t.id), labels: ranked.slice(0, 6).map(t => t.id) }, {
        eyebrow: 'Style map', title: 'The outliers on the style map', legend: LEAGUE_LEGEND, subtitle: 'The eight most unusual are highlighted; most sit at the edges.',
        explain: { measure: 'The two main directions of variation in Team Lab’s six style dimensions.', limits: 'Some unusual teams look central on a flat map because what sets them apart is on other dimensions.' },
      }),
      block.figure({ type: 'fingerprint', dims: teams.dims, a: dims(top), b: nn ? dims(nn) : null, names: [label(top), nn ? label(nn) : ''] }, { eyebrow: 'Fingerprint', title: `${label(top)}${nn ? ` against its closest match, ${label(nn)}` : ''}`, subtitle: 'Purple: the outlier. Amber: the nearest team-season.', explain: { measure: 'Each spoke is a style dimension: the average standard score of its stats within the team’s own league-season.', population: 'Every team in the same league and season.', reading: 'Further out means more of that trait than the league average (the dashed ring). Shape matters more than size.', limits: 'Style, not quality: two very different teams can share a shape. Different leagues are compared on their own terms.' } }),
    ].filter(Boolean),
    method: ['Team Lab precomputes, for every team-season with full style data, the average gap to its five nearest neighbours.'],
    limits: ['Style metrics are relative to each league-season.'],
    related: [`How do ${top.name} play?`, `Which teams play most like ${label(top)}?`, 'Who is the most unusual player in the Premier League?'],
    links: [{ label: 'Team Lab discoveries', to: '/scout-lab/teams' }],
    controls: [{ key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, l]) => ({ value, label: l }))] }],
    source: SOURCE,
  }
}

/** Goal difference against expected goal difference, team by team. */
export async function teamLuckReport(p, { teams }) {
  const seasons = [...new Set(teams.rows.filter(t => !t.current && t.luck?.xgN).map(t => t.season))].sort()
  const season = p.seasons?.[0] && seasons.includes(p.seasons[0]) ? p.seasons[0] : p.seasons?.[0] ? null : seasons.at(-1)
  if (!season) return { empty: `No expected-goals data for ${p.seasons[0]}: it starts in ${seasons[0]}.` }
  const rows = teams.rows.filter(t => t.season === season && t.luck?.xgN >= 10 && (!p.leagues?.length || p.leagues.includes(t.league)))
    .map(t => { const l = t.luck; const gd = (l.xgGf - l.xgGa) / l.xgN, xgd = (l.xg - l.xga) / l.xgN; return { t, gd, xgd, diff: gd - xgd, att: (l.xgGf - l.xg) / l.xgN, def: (l.xga - l.xgGa) / l.xgN } })
  if (!rows.length) return { empty: 'No teams with expected-goals data fit those filters.' }
  const over = p.over
  const ranked = rows.slice().sort((a, b) => over ? b.diff - a.diff : a.diff - b.diff)
  const top = ranked[0]
  const scope = `${season}${p.leagues?.length ? `, ${list(p.leagues.map(l => LEAGUE_SHORT[l]))}` : ', all five leagues'}`
  return {
    eyebrow: 'Expected goals',
    headline: `${top.t.name} ${over ? 'outperformed' : 'underperformed'} their expected goal difference by the most (${scope})`,
    dek: `${top.t.name}’s goal difference was ${top.gd >= 0 ? '+' : '−'}${Math.abs(top.gd).toFixed(2)} a match against an expected ${top.xgd >= 0 ? '+' : '−'}${Math.abs(top.xgd).toFixed(2)}: ${Math.abs(top.diff).toFixed(2)} a match ${top.diff < 0 ? 'worse' : 'better'} than their chances suggested. They finished ${finishText(top.t, ordinal)}.`,
    assumptions: ['“Expected results” read as expected goal difference: we don’t have an expected-points model, and goal difference drives points.', p.seasons?.length ? null : `No season named: used ${season}, the latest complete season with expected goals.`].filter(Boolean),
    confidence: { level: 'medium', text: 'Gaps between goals and expected goals mix finishing and goalkeeping skill with luck. Over a season, gaps of ±0.3 a match happen to ordinary teams.' },
    blocks: [
      block.stats([{ label: over ? 'Biggest overperformer' : 'Biggest underperformer', value: top.t.name, note: `${top.diff >= 0 ? '+' : '−'}${Math.abs(top.diff).toFixed(2)} a match` }, { label: 'From attack', value: `${top.att >= 0 ? '+' : '−'}${Math.abs(top.att).toFixed(2)}`, note: 'goals minus xG' }, { label: 'From defence', value: `${top.def >= 0 ? '+' : '−'}${Math.abs(top.def).toFixed(2)}`, note: 'xG against minus conceded' }, { label: 'Teams', value: rows.length }]),
      block.findings(ranked.slice(0, 4).map(x => `${x.t.name} (${finishText(x.t, ordinal)}): ${x.diff >= 0 ? '+' : '−'}${Math.abs(x.diff).toFixed(2)} a match, ${Math.abs(x.att) > Math.abs(x.def) ? `mostly at the attacking end (scored ${Math.abs(x.att * x.t.luck.xgN).toFixed(1)} ${x.att >= 0 ? 'more' : 'fewer'} than expected over the season)` : `mostly at the defensive end (conceded ${Math.abs(x.def * x.t.luck.xgN).toFixed(1)} ${x.def >= 0 ? 'fewer' : 'more'} than expected)`}.`)),
      block.figure({ type: 'ranked', items: ranked.slice(0, 15).map(x => ({ id: x.t.id, label: x.t.name, sub: `${finishText(x.t, ordinal)} · ${LEAGUE_SHORT[x.t.league]}`, value: x.diff, display: `${x.diff >= 0 ? '+' : '−'}${Math.abs(x.diff).toFixed(2)}`, href: teamPath(x.t, x.t.skey), extra: [['Goal diff / match', x.gd.toFixed(2)], ['Expected / match', x.xgd.toFixed(2)]] })), fmt: 'signed2', unit: 'per match' }, {
        eyebrow: 'Ranked', title: 'Goal difference minus expected goal difference, per match', subtitle: scope,
        explain: { measure: 'Actual goal difference per match minus expected goal difference per match, over the matches where expected goals were recorded.', reading: over ? 'Longer bars: results ahead of the chances.' : 'Orange bars below zero: results behind the chances.', limits: 'Expected goals is a model of chance quality; it doesn’t see the goalkeeper or the finisher.' },
      }),
      block.figure({ type: 'scatter', points: rows.map(x => ({ id: x.t.id, x: x.xgd, y: x.gd, name: x.t.name, short: x.t.name.split(' ').slice(-1)[0], sub: finishText(x.t, ordinal), group: x.t.league })), xLabel: 'Expected goal difference per match', yLabel: 'Actual goal difference per match', diagonal: true, named: ranked.slice(0, 5).map(x => x.t.id).concat(ranked.slice(-3).map(x => x.t.id)) }, {
        eyebrow: 'Every team', title: 'Results against chances', legend: LEAGUE_LEGEND, subtitle: 'On the diagonal, goal difference matches expected goal difference. Below it: underperforming.',
        explain: { measure: 'Each dot is a team-season: expected goal difference per match (across) against actual (up).', reading: 'Distance below the dashed diagonal is the underperformance.', limits: 'Teams far from the diagonal tend to move back towards it the next season, but not always.' },
      }),
    ],
    method: ['Expected goals and goals over the same matches, from the league data.'],
    limits: [`Expected goals start in ${seasons[0]} in our data.`],
    related: [(teams.byClub.get(top.t.tid) || []).some(x => x.start === top.t.start - 1) ? `Why has ${top.t.name}’s performance changed between ${(teams.byClub.get(top.t.tid) || []).find(x => x.start === top.t.start - 1).season} and ${season}?` : `How do ${top.t.name} play?`, `Which teams are statistically ${over ? 'underperforming' : 'overperforming'} their expected results?`],
    links: [{ label: `${top.t.name} in Team Lab`, to: teamPath(top.t, top.t.skey) }],
    controls: [{ key: 'seasons', label: 'Season', value: season, options: seasons.slice().reverse().map(s => ({ value: s, label: s })) }, { key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, l]) => ({ value, label: l }))] }, { key: 'over', label: 'Show', value: over ? '1' : '', options: [{ value: '', label: 'Underperformers' }, { value: '1', label: 'Overperformers' }] }],
    source: SOURCE,
  }
}


/** Two team-seasons side by side: results, style fingerprint and the biggest style gaps. */
export async function teamCompareReport(p, { teams, loaders }) {
  const [ta, tb] = p.tids
  const A = pickTeamRow(teams, ta, { season: p.seasons?.[0] }).row, B = pickTeamRow(teams, tb, { season: p.seasons?.[1] ?? p.seasons?.[0] }).row
  if (!A || !B) return null
  const [cA, cB] = await Promise.all([loaders.club(A.tid), loaders.club(B.tid)])
  const sA = cA?.seasons.find(s => s.id === A.id), sB = cB?.seasons.find(s => s.id === B.id)
  const dA = teamDims(A.z, teams.metrics, teams.dims), dB = teamDims(B.z, teams.metrics, teams.dims)
  const gaps = teams.dims.map((d, k) => ({ d, g: (dA[k] ?? 0) - (dB[k] ?? 0) })).sort((x, y) => Math.abs(y.g) - Math.abs(x.g))
  const rows = sA && sB ? teams.metrics.map((m, k) => ({ key: m.key, label: m.label, before: sB.pct[k], after: sA.pct[k], better: null })).filter(r => r.before != null && r.after != null).sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before)).slice(0, 8) : []
  const sim = teamSim(teams, A, B)
  return {
    eyebrow: 'Team comparison',
    headline: `${label(A)} and ${label(B)}: the biggest difference is ${gaps[0].d.label.toLowerCase()}`,
    dek: `${label(A)} (${finishText(A, ordinal)}, ${A.ppm.toFixed(2)} points a match) against ${label(B)} (${finishText(B, ordinal)}, ${B.ppm.toFixed(2)}). Style scores are relative to each team’s own league and season.`,
    assumptions: [],
    confidence: { level: 'medium', text: 'Style scores describe what each team did with and without the ball, measured against its own league that season.' },
    blocks: [
      block.stats([{ label: 'Style similarity', value: sim == null ? 'n/a' : Math.round(sim), note: 'out of 100' }, { label: `${A.name} pts/match`, value: A.ppm.toFixed(2) }, { label: `${B.name} pts/match`, value: B.ppm.toFixed(2) }, { label: 'Goals for, per match', value: `${(A.gf / A.p).toFixed(2)} v ${(B.gf / B.p).toFixed(2)}` }]),
      block.findings(gaps.slice(0, 3).map(x => `${x.d.label}: ${x.g > 0 ? A.name : B.name} higher (${Math.abs(x.g).toFixed(1)} sd apart). ${x.d.blurb}.`)),
      block.figure({ type: 'fingerprint', dims: teams.dims, a: dA, b: dB, names: [label(A), label(B)] }, {
        eyebrow: 'Fingerprints', title: 'Two styles, one chart', subtitle: `Purple: ${label(A)}. Amber: ${label(B)}. Dashed ring: league average.`,
        explain: { measure: 'Each spoke averages the team’s standard scores on that dimension’s style metrics, within its own league-season.', limits: 'Style, not quality.' },
      }),
      rows.length && block.figure({ type: 'dumbbell', rows, names: [label(B), label(A)], domain: [0, 100], fmt: 'n0', axisLabel: 'percentile in league' }, {
        eyebrow: 'Biggest gaps', title: 'Where they differ most', subtitle: `League percentile. Grey: ${label(B)}. Purple: ${label(A)}.`,
        explain: { measure: 'Team Lab style metrics as percentiles within each team’s own league-season.', limits: 'Percentiles depend on the rest of each league.' },
      }),
    ].filter(Boolean),
    method: ['Team Lab style metrics, as standard scores and percentiles within each league-season.'],
    limits: ['League matches only.'],
    related: [`Which teams play most like ${label(A)}?`, `How do ${B.name} play?`],
    links: [{ label: 'Open the side-by-side comparison', to: teamComparePath(A.id, B.id) }],
    controls: [],
    source: SOURCE,
  }
}

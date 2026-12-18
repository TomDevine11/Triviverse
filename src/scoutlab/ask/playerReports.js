// Player report builders. Each takes a plan's params and the loaded data, runs the existing
// analytical functions (nearest neighbours, explanations, standard scores) and assembles a
// report from blocks. Nothing here writes a number that didn't come out of the data.

import { cityBlock, explain, metricWeights, neighbours } from '../engine'
import { dimScores, loadPlayer, ordinal, playerPath, similarPath, surname } from '../lab'
import {
  LEAGUE_SHORT, POS_WORD, SOURCE, block, completeSeasons, dimPercentiles, fmtZ, list, nearest, pickRow, plural, popEntry, seasonTag, short,
  similarityConfidence, standout, sub, zColumn,
} from './common'

const MAP_MAX = 1200

function poolFilter(index, { season, leagues, group, maxAge, minAge, min }) {
  return r => r.min >= (min ?? index.refMinutes) && (!season || r.season === season) && (!leagues?.length || leagues.includes(r.league))
    && (!group || r.pos === group) && (maxAge == null || (r.age != null && r.age <= maxAge)) && (minAge == null || (r.age != null && r.age >= minAge))
}

const phraseOf = (index, x) => index.metrics[x.i][x.high ? 'hi' : 'lo']
const metricWord = (index, x) => index.metrics[x.i].label.toLowerCase().replace(' (no penalties)', '')

/** Rows for the comparison table and the parallel coordinates of a ranked list. */
function rankedRows(index, subject, results, w, n = 10) {
  return results.slice(0, n).map((r, k) => {
    const { alike } = explain(subject, r.player, w, index.metrics, 2)
    return { id: r.player.id, rank: k + 1, name: r.player.name, href: playerPath(r.player, r.player.skey), sub: sub(r.player), score: r.score,
      note: alike.length ? `Both ${alike.map(x => phraseOf(index, x)).join(' and ')}` : 'No standout trait in common' }
  })
}

function neighbourFigures(index, subject, pool, results, w, { scopeText }) {
  const top = results[0]
  // The map shows the subject's local neighbourhood: the closest MAP_MAX of the population.
  const mapPop = [subject, ...results.slice(0, MAP_MAX).map(r => r.player)]
  const trimmed = pool.length > MAP_MAX
  const dp = dimPercentiles(index, pool.concat(subject))
  const par = [subject, ...results.slice(0, 5).map(r => r.player)].map(p => ({ id: p.id, label: `${short(p)} ${p.season.slice(2)}`, values: dp.pct(p.z) }))
  const highlights = standout(index, subject, 5).map(x => x.k)
  const differ = explain(subject, top.player, w, index.metrics, 4).different.map(d => d.i)
  const keys = [...new Set([...highlights, ...differ])].slice(0, 9)
  return [
    block.figure({ type: 'embedding', population: mapPop.map(popEntry), weights: w, refId: subject.id, neighbours: results.slice(0, MAP_MAX).map(r => ({ id: r.player.id, score: r.score })), metrics: index.metrics }, {
      eyebrow: 'Similarity map', title: `${surname(subject.name)}’s statistical neighbourhood`,
      subtitle: `${trimmed ? `The ${MAP_MAX.toLocaleString('en-GB')} closest of ${pool.length.toLocaleString('en-GB')} player-seasons compared` : `All ${pool.length.toLocaleString('en-GB')} player-seasons compared`} (${scopeText}). Numbers are true ranks.`,
      explain: {
        measure: 'Each dot is a player-season placed by the two strongest directions of variation in its 23 standard scores (a weighted principal component analysis, the same weighting the search uses).',
        population: scopeText,
        reading: 'Closer usually means more similar, but the ranking itself is calculated from all 23 stats. A grey dot beside the reference only looks close: hover it to see its true rank and where it differs.',
        limits: 'A flat map of a 23-dimensional profile bends some distances. It is not a map of where players stand on the pitch, and the axes have no fixed football meaning.',
      },
    }),
    block.figure({ type: 'parallel', axes: dp.dims.map(d => ({ key: d.key, label: d.label, short: d.label.split(' ')[0] })), players: par }, {
      eyebrow: 'Profiles side by side', title: `${surname(subject.name)} and the five closest, dimension by dimension`,
      subtitle: 'Percentile of each dimension score within the comparison population. The shaded band is the middle half.',
      explain: { measure: 'Six dimension scores, each the average standard score of its stats (bad stats such as being dispossessed turned round).', units: 'Percentile, 0 to 100, within the population compared.', reading: 'Lines that run together are alike in shape; hover a name to bring its line forward.' },
    }),
    block.figure({ type: 'distRows', names: [short(subject), short(top.player)], rows: keys.map(k => ({ key: index.metrics[k].key, label: index.metrics[k].label, values: zColumn(pool, k), a: subject.z[k], b: top.player.z[k], fmt: 'z', invert: index.metrics[k].invert })) }, {
      eyebrow: 'Where they sit', title: `${surname(subject.name)} against ${surname(top.player.name)}, in the population’s distribution`,
      subtitle: 'Grey: the population’s spread. Purple: ' + subject.name + '. Amber: ' + top.player.name + '.',
      explain: { measure: 'Standard scores: how far above or below his own league-season’s average regular each player is, in standard deviations.', population: scopeText, reading: 'The dark band is the middle half of the population; the tick is its median. The numbers on the right are percentiles.', limits: 'Standard scores make leagues and seasons comparable, but a +1 in one league is not proof of equal quality in another.' },
    }),
  ]
}

function rankedTable(rows, title, subtitle) {
  return block.table({ title, subtitle, columns: [{ key: 'rank', label: '#', align: 'right' }, { key: 'name', label: 'Player', link: 'href', subKey: 'sub' }, { key: 'score', label: 'Match', fmt: 'score', bar: 100 }, { key: 'note', label: 'What they share', muted: true }], rows })
}

export async function similarReport(p, { index }) {
  const person = index.byPlayer.get(p.pid)?.at(-1)
  if (!person) return null
  const assumptions = []
  let subject, poolSeason = p.season || null
  if (poolSeason) {
    const r = pickRow(index, p.pid, { season: poolSeason })
    subject = r.row
    if (!r.exact) assumptions.push(`${person.name} has no ${poolSeason} season in our data (his ${index.byPlayer.get(p.pid).length > 1 ? 'seasons run' : 'season is'} ${list([...new Set(index.byPlayer.get(p.pid).map(seasonTag))])}). We took his ${seasonTag(subject)} season and searched every ${poolSeason} player-season for the closest match.`)
  } else {
    subject = pickRow(index, p.pid).row
    assumptions.push(`No season was named, so we used ${person.name}’s ${seasonTag(subject)} season (his latest complete one with ${index.refMinutes}+ minutes) and searched every season since 2015/16.`)
  }
  const pool = index.players.filter(r => r.pid !== subject.pid && poolFilter(index, { season: poolSeason, leagues: p.leagues, group: p.group, maxAge: p.maxAge })(r))
  if (!pool.length) return { empty: `Nobody in ${poolSeason ?? 'the data'} fits those filters with ${index.refMinutes}+ minutes.` }
  const { w, results } = nearest(index, subject, pool)
  const top = results[0], self = index.twin.self
  const conf = similarityConfidence(top.score, self, subject.min, index.refMinutes)
  const { alike, different } = explain(subject, top.player, w, index.metrics, 4)
  const scope = [poolSeason ? `${poolSeason} player-seasons` : 'player-seasons from every season', p.leagues?.length ? `in ${list(p.leagues.map(l => LEAGUE_SHORT[l]))}` : 'from all five leagues',
    p.group ? `(${POS_WORD[p.group]} only)` : '', p.maxAge != null ? `aged ${p.maxAge} or under` : '', `with ${index.refMinutes}+ minutes`].filter(Boolean).join(' ')
  const gap = top.score - (results[1]?.score ?? top.score)
  const figs = neighbourFigures(index, subject, pool, results, w, { scopeText: scope })
  return {
    eyebrow: 'Player similarity',
    headline: `${top.player.name} is ${surname(subject.name)}’s closest statistical match${poolSeason ? ` in ${poolSeason}` : ''}`,
    dek: `Of ${plural(pool.length, 'player-season')} compared, ${top.player.name} (${top.player.club}, ${seasonTag(top.player)}) comes closest to ${subject.name}’s ${seasonTag(subject)} profile, with a match score of ${Math.round(top.score)} out of 100.${gap < 2 && results[1] ? ` ${results[1].player.name} is effectively level on ${Math.round(results[1].score)}.` : ''}`,
    assumptions, confidence: conf,
    blocks: [
      block.stats([
        { label: 'Closest match', value: short(top.player), note: seasonTag(top.player) },
        { label: 'Match score', value: Math.round(top.score), note: `0 = two random players, 100 = identical` },
        { label: 'Self-match benchmark', value: self, note: 'a player against his own other half-season' },
        { label: 'Compared', value: pool.length.toLocaleString('en-GB'), note: 'player-seasons' },
      ]),
      block.findings([
        alike.length ? `Both ${alike.map(x => phraseOf(index, x)).join(', ').replace(/, ([^,]*)$/, ' and $1')}: that shared profile drives the match.` : 'They share no strongly distinctive trait: the match comes from being similar across many average stats.',
        different[0] && `The biggest difference is ${metricWord(index, different[0])}: ${top.player.name} is ${different[0].gap < 0 ? 'higher' : 'lower'} (${fmtZ(top.player.z[different[0].i])} against ${fmtZ(subject.z[different[0].i])}).`,
        results[1] && `Next closest: ${list(results.slice(1, 4).map(r => `${r.player.name} (${seasonTag(r.player)}, ${Math.round(r.score)})`))}.`,
        conf.text,
      ]),
      figs[0],
      rankedTable(rankedRows(index, subject, results, w), 'The ten closest', `Match score out of 100 against ${subject.name}, ${seasonTag(subject)}.`),
      ...figs.slice(1),
      block.contrast(alike.map(x => ({ text: `Both ${phraseOf(index, x)}`, a: fmtZ(subject.z[x.i]), b: fmtZ(top.player.z[x.i]) })), different.map(x => ({ text: index.metrics[x.i].label, a: fmtZ(subject.z[x.i]), b: fmtZ(top.player.z[x.i]) })), [subject.name, top.player.name]),
    ],
    method: [
      `Every player-season becomes 23 standard scores, each measured against the regulars of its own league and season, so a ${seasonTag(subject)} profile can be set against any other.`,
      'Similarity is the weighted average gap across those stats, each of the six dimensions counting equally. A score of 100 means identical, 0 means no closer than two players picked at random.',
      `The benchmark: split a regular’s season into odd and even matches, and the two halves typically score ${self} against each other.`,
    ],
    limits: ['It compares what players did on the ball, not off-the-ball running, pressing or positioning.', 'Team style shapes numbers: a midfielder in a 65%-possession side will look different from the same player in a relegation fight.', 'Similar does not mean equally good: each season is scored against its own league.'],
    related: [`Who played most like ${surname(person.name)} at ${Math.max(18, (subject.age ?? 24) - 3)}?`, `Compare ${surname(subject.name)} and ${surname(top.player.name)}`, `How has ${person.name} developed?`, `Who is ${top.player.name}’s closest statistical match?`],
    links: [{ label: `Tune the search for ${surname(subject.name)}`, to: similarPath(subject.id, top.player.id) }, { label: `${subject.name}’s profile`, to: playerPath(subject, subject.skey) }],
    controls: [
      { key: 'season', label: 'Search in', value: p.season ?? '', options: [{ value: '', label: 'Every season' }, ...index.seasons.map(s => s.season).filter((v, i, a) => a.indexOf(v) === i).map(s => ({ value: s, label: s }))] },
      { key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, label]) => ({ value, label }))] },
      { key: 'group', label: 'Position', value: p.group ?? '', options: [{ value: '', label: 'Any' }, { value: 'DEF', label: 'Defenders' }, { value: 'MID', label: 'Midfielders' }, { value: 'FWD', label: 'Forwards' }] },
    ],
    source: SOURCE,
  }
}

export async function atAgeReport(p, { index }) {
  const person = index.byPlayer.get(p.pid)?.at(-1)
  if (!person) return null
  const { row: subject, exact } = pickRow(index, p.pid, { age: p.age })
  const assumptions = []
  if (!exact) {
    const ages = [...new Set(index.byPlayer.get(p.pid).map(r => r.age))].sort((a, b) => a - b)
    assumptions.push(`We don’t have ${person.name} at ${p.age}: our data has him at ${list(ages.map(String))} (seasons covered: Premier League from 2015/16, other leagues from 2020/21). We used the nearest, his ${seasonTag(subject)} season at ${subject.age}, as the profile to match.`)
  }
  const pool = index.players.filter(r => r.pid !== subject.pid && r.age === p.age && r.min >= index.refMinutes && r.pos === subject.pos && (!p.leagues?.length || p.leagues.includes(r.league)))
  if (!pool.length) return { empty: `No ${POS_WORD[subject.pos]} aged ${p.age} with ${index.refMinutes}+ minutes fit these filters.` }
  const { w, results } = nearest(index, subject, pool)
  const top = results[0]
  const later = pid => (index.byPlayer.get(pid) || [])
  const nextOf = r => later(r.player.pid).filter(x => x.season > r.player.season && x.min >= index.refMinutes)
  const rows = rankedRows(index, subject, results, w).map((row, k) => {
    const nx = nextOf(results[k])
    return { ...row, note: `${row.note}. ${nx.length ? `${plural(nx.length, 'later regular season')} in our data` : 'No later regular season in our data yet'}` }
  })
  const current = results.slice(0, 10).filter(r => +r.player.season.slice(0, 4) >= index.seasons.find(s => !s.complete)?.start - 1)
  const scope = `${POS_WORD[subject.pos]} aged ${p.age} with ${index.refMinutes}+ minutes, any season${p.leagues?.length ? `, ${list(p.leagues.map(l => LEAGUE_SHORT[l]))}` : ''}`
  const conf = similarityConfidence(top.score, index.twin.self, subject.min, index.refMinutes)
  const { alike } = explain(subject, top.player, w, index.metrics, 3)
  const figs = neighbourFigures(index, subject, pool, results, w, { scopeText: scope })
  return {
    eyebrow: 'Same age, same profile',
    headline: `At ${p.age}, ${top.player.name} played most like ${surname(person.name)}${exact ? '' : ` did at ${subject.age}`}`,
    dek: `We compared ${person.name}’s ${seasonTag(subject)} profile with every ${p.age}-year-old ${POS_WORD[subject.pos].slice(0, -1)} season in the data (${plural(pool.length, 'player-season')}). ${top.player.name} in ${seasonTag(top.player)} is closest, scoring ${Math.round(top.score)}.`,
    assumptions, confidence: conf,
    blocks: [
      block.stats([
        { label: 'Closest at ' + p.age, value: short(top.player), note: seasonTag(top.player) },
        { label: 'Match score', value: Math.round(top.score), note: `benchmark ${index.twin.self}` },
        { label: `${p.age}-year-olds compared`, value: pool.length.toLocaleString('en-GB'), note: POS_WORD[subject.pos] },
        { label: 'From the current or last season', value: current.length, note: 'in the top ten' },
      ]),
      block.findings([
        alike.length && `What they share: both ${alike.map(x => phraseOf(index, x)).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`,
        current.length ? `Still active and in the top ten: ${list(current.slice(0, 4).map(r => `${r.player.name} (${r.player.club})`))}.` : 'None of the ten closest is from the last two seasons.',
        conf.text,
      ]),
      figs[0],
      rankedTable(rows, `The closest ${p.age}-year-olds`, 'With what our data shows of their later careers.'),
      figs[1],
    ],
    method: ['The profile is the 23 standard scores of the reference season, compared with every same-position season by a player of the asked age.', 'Later careers count seasons with 900+ league minutes in our five leagues; moves outside them are invisible, so “no later season” can mean a move abroad, not a decline.'],
    limits: ['Age is the age at the start of the season, from the data provider.', 'One season at a given age is a small sample of a career.'],
    related: [`Who was ${surname(person.name)}’s closest statistical match in ${seasonTag(subject).slice(0, 7)}?`, `Compare ${surname(subject.name)} and ${surname(top.player.name)}`, `How has ${top.player.name} developed?`],
    links: [{ label: 'Find current players who resemble him (Younger versions)', to: `/scout-lab/recruitment/younger?player=${encodeURIComponent(subject.id)}` }],
    controls: [{ key: 'age', label: 'Age', value: String(p.age), options: Array.from({ length: 17 }, (_, k) => ({ value: String(k + 18), label: String(k + 18) })) }],
    source: SOURCE,
  }
}

export async function compareReport(p, { index }) {
  const [pa, pb] = p.pids
  const A = pickRow(index, pa, { season: p.seasons?.[0] ?? p.season }).row, B = pickRow(index, pb, { season: p.seasons?.[1] ?? p.season }).row
  if (!A || !B) return null
  const w = metricWeights(index.metrics)
  const d = cityBlock(A.z, B.z, w)
  const score = neighbours(A, [B], { w, metrics: index.metrics })[0]?.score
  const pool = index.players.filter(r => r.min >= index.refMinutes && (r.skey === A.skey || r.skey === B.skey))
  const { alike, different } = explain(A, B, w, index.metrics, 4)
  const dimsA = dimScores(A.z, index.metrics, index.dims), dimsB = dimScores(B.z, index.metrics, index.dims)
  const leads = index.dims.map((dm, k) => ({ dm, gap: (dimsA[k] ?? 0) - (dimsB[k] ?? 0) })).sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap))
  const keys = [...new Set([...standout(index, A, 5).map(x => x.k), ...standout(index, B, 5).map(x => x.k), ...different.map(x => x.i)])].slice(0, 12)
  const assumptions = [p.season || p.seasons ? null : `Used each player’s latest complete season with ${index.refMinutes}+ minutes: ${A.name} ${seasonTag(A)}, ${B.name} ${seasonTag(B)}.`].filter(Boolean)
  return {
    eyebrow: 'Head to head',
    headline: `${surname(A.name)} and ${surname(B.name)}: ${score >= index.twin.self * 0.75 ? 'closely alike' : score >= 25 ? 'related profiles' : 'different players'}`,
    dek: `${A.name} (${seasonTag(A)}) against ${B.name} (${seasonTag(B)}). Their match score is ${Math.round(score)} out of 100; the biggest gap is in ${leads[0].dm.label.toLowerCase()}, where ${leads[0].gap > 0 ? surname(A.name) : surname(B.name)} is ahead.`,
    assumptions, confidence: { level: A.min >= index.refMinutes && B.min >= index.refMinutes ? 'medium' : 'low', text: 'A comparison of two seasons’ statistical profiles, each against its own league. It says how they played, not who is better.' },
    blocks: [
      block.stats([{ label: 'Match score', value: Math.round(score), note: `benchmark ${index.twin.self}` }, { label: 'Average gap', value: d.toFixed(2), note: 'standard deviations per stat' }, { label: surname(A.name), value: A.min.toLocaleString('en-GB'), note: 'minutes' }, { label: surname(B.name), value: B.min.toLocaleString('en-GB'), note: 'minutes' }]),
      block.findings([
        ...leads.slice(0, 3).map(l => `${l.dm.label}: ${l.gap > 0 ? surname(A.name) : surname(B.name)} is higher (${Math.abs(l.gap).toFixed(2)} sd apart on the dimension average).`),
        alike.length ? `In common: both ${alike.map(x => phraseOf(index, x)).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'No strongly distinctive trait in common.',
      ]),
      block.figure({ type: 'fingerprint', dims: index.dims, a: dimsA, b: dimsB, names: [A.name, B.name] }, {
        eyebrow: 'Shape', title: 'Six-dimension fingerprints', subtitle: `Purple: ${A.name}. Amber: ${B.name}. Dashed ring: league average; edge: about the top 5%.`,
        explain: { measure: 'Each spoke is a dimension score: the average standard score of its stats within the player’s own league-season.', limits: 'Different seasons and leagues are compared on their own terms, not on a single quality scale.' },
      }),
      block.figure({ type: 'distRows', names: [short(A), short(B)], rows: keys.map(k => ({ key: index.metrics[k].key, label: index.metrics[k].label, values: zColumn(pool, k), a: A.z[k], b: B.z[k], fmt: 'z', invert: index.metrics[k].invert })) }, {
        eyebrow: 'Stat by stat', title: 'Where each sits in the distribution', subtitle: `Population: regulars of ${list([...new Set([seasonTag(A), seasonTag(B)])])}.`,
        explain: { measure: 'Standard score against the player’s own league-season average regular.', units: 'Standard deviations; percentile on the right.', reading: 'Purple is ' + A.name + ', amber ' + B.name + '.' },
      }),
      block.contrast(alike.map(x => ({ text: `Both ${phraseOf(index, x)}`, a: fmtZ(A.z[x.i]), b: fmtZ(B.z[x.i]) })), different.map(x => ({ text: index.metrics[x.i].label, a: fmtZ(A.z[x.i]), b: fmtZ(B.z[x.i]) })), [A.name, B.name]),
    ],
    method: ['Both seasons are described by the same 23 standard scores; the match score is the site’s similarity measure.'],
    limits: ['A season is one sample: injuries, team role and form all shape it.'],
    related: [`Who was ${A.name}’s closest statistical match?`, `How has ${B.name} developed?`, `Who played most like ${surname(A.name)} at 21?`],
    links: [{ label: 'Open the full comparison', to: similarPath(A.id, B.id) }],
    controls: [],
    source: SOURCE,
  }
}

export async function developmentReport(p, { index }) {
  const rows = (index.byPlayer.get(p.pid) || []).filter(r => r.min >= index.showMinutes)
  if (!rows.length) return null
  const person = rows.at(-1)
  // One point per season: if he played in two leagues in a season, the larger stint.
  const bySeason = new Map()
  for (const r of rows) if (!bySeason.has(r.season) || bySeason.get(r.season).min < r.min) bySeason.set(r.season, r)
  const seasons = [...bySeason.values()].sort((a, b) => a.season.localeCompare(b.season))
  const done = completeSeasons(index)
  const dims = index.dims
  const scores = seasons.map(r => dimScores(r.z, index.metrics, dims))
  const firstReg = seasons.findIndex(r => r.min >= index.refMinutes), lastReg = seasons.map(r => r.min >= index.refMinutes).lastIndexOf(true)
  const change = firstReg >= 0 && lastReg > firstReg ? dims.map((dm, k) => ({ dm, d: (scores[lastReg][k] ?? 0) - (scores[firstReg][k] ?? 0) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)) : []
  const moves = seasons.map((r, i) => i && r.club !== seasons[i - 1].club ? { x: i, label: `→ ${r.club}` } : null).filter(Boolean)
  const per90 = (n, r) => r.min ? (n * 90) / r.min : null
  const xLabels = seasons.map(r => r.season.slice(2))
  const ga = seasons.map((r, i) => ({ x: i, y: per90(r.goals + r.assists, r), label: r.season, hollow: r.min < index.refMinutes || !done.has(r.season), note: `${r.goals} g, ${r.assists} a in ${r.min} min` }))
  const best = ga.filter(x => !x.hollow).sort((a, b) => b.y - a.y)[0]
  return {
    eyebrow: 'Development',
    headline: change.length ? `${person.name}: ${change[0].d > 0 ? 'more' : 'less'} ${change[0].dm.label.toLowerCase()}${change[1] ? `, ${change[1].d > 0 ? 'more' : 'less'} ${change[1].dm.label.toLowerCase()}` : ''} since ${seasons[firstReg].season}` : `${person.name}, season by season`,
    dek: `${plural(seasons.length, 'season')} in our data, ${seasons[0].season} to ${seasons.at(-1).season}${moves.length ? `, at ${list([...new Set(seasons.map(r => r.club))])}` : `, all at ${person.club}`}. Each season is scored against its own league, so the lines show how his role and output changed relative to his peers.`,
    assumptions: seasons.some(r => !done.has(r.season)) ? [`${seasons.at(-1).season} is still being played: its point is hollow and may move.`] : [],
    confidence: { level: seasons.filter(r => r.min >= index.refMinutes).length >= 3 ? 'medium' : 'low', text: `${seasons.filter(r => r.min >= index.refMinutes).length} of these seasons have ${index.refMinutes}+ minutes. Hollow points have fewer minutes or are unfinished, so read them loosely.` },
    blocks: [
      block.stats([
        { label: 'Seasons', value: seasons.length, note: `${seasons[0].season.slice(0, 4)}–${seasons.at(-1).season.slice(5)}` },
        { label: 'Goals + assists', value: seasons.reduce((s, r) => s + r.goals + r.assists, 0), note: 'league, in our data' },
        best && { label: 'Best G+A per 90', value: best.y.toFixed(2), note: best.label },
        { label: 'Clubs', value: new Set(seasons.map(r => r.club)).size, note: list([...new Set(seasons.map(r => short({ name: r.club })))].slice(0, 3)) },
      ]),
      block.findings([
        ...change.slice(0, 3).map(c => `${c.dm.label}: ${c.d > 0 ? 'up' : 'down'} ${Math.abs(c.d).toFixed(2)} standard deviations between ${seasons[firstReg].season} and ${seasons[lastReg].season} (${c.dm.blurb.toLowerCase()}).`),
        moves.length ? `Moves in the data: ${list(moves.map(m => `${seasons[m.x].club} in ${seasons[m.x].season}`))}.` : null,
      ]),
      block.figure({ type: 'multiples', items: dims.map((dm, k) => ({ key: dm.key, title: dm.label, series: [{ key: dm.key, label: dm.label, points: seasons.map((r, i) => ({ x: i, y: scores[i][k], label: r.season, hollow: r.min < index.refMinutes || !done.has(r.season) })) }] })), xLabels, annotations: moves, zeroLine: 0, yFmt: 'z1' }, {
        eyebrow: 'Small multiples', title: 'Six dimensions, season by season', subtitle: 'Each panel is one dimension score against his league-season’s average regular (the dashed line). Club moves are marked.',
        explain: { measure: 'Dimension score: the average standard score of the stats in that dimension.', units: 'Standard deviations from the league-season average regular.', reading: 'A rising line means more of that, relative to peers in that season. Hollow points: under 900 minutes or season unfinished.', limits: 'Changes of club, role or league move these lines as much as development does.' },
      }),
      block.figure({ type: 'trajectory', series: [{ key: 'ga', label: 'Goals + assists per 90', points: ga }], xLabels, annotations: moves, yFmt: 'n2', yLabel: 'per 90 minutes' }, {
        eyebrow: 'Output', title: 'Goals plus assists per 90 minutes', subtitle: 'League matches only. Penalties included.',
        explain: { measure: 'League goals plus assists, divided by minutes, times 90.', limits: 'Raw output depends on role and team: a holding midfielder’s line will sit low whatever his quality.' },
      }),
      block.table({ title: 'Every season', columns: [{ key: 'season', label: 'Season' }, { key: 'club', label: 'Club', subKey: 'league' }, { key: 'min', label: 'Min', align: 'right' }, { key: 'goals', label: 'G', align: 'right' }, { key: 'assists', label: 'A', align: 'right' }, { key: 'age', label: 'Age', align: 'right' }],
        rows: seasons.map(r => ({ id: r.id, season: r.season, club: r.club, league: LEAGUE_SHORT[r.league], min: r.min.toLocaleString('en-GB'), goals: r.goals, assists: r.assists, age: r.age ?? '–', href: playerPath(r, r.skey) })) }),
    ],
    method: ['Dimension scores average the standard scores of each dimension’s stats, against the player’s own league-season.'],
    limits: ['Only league seasons in our coverage appear: Premier League from 2015/16, other leagues from 2020/21.'],
    related: [`Who was ${person.name}’s closest statistical match?`, `Who played most like ${surname(person.name)} at 21?`],
    links: [{ label: `${person.name}’s full profile`, to: playerPath(person) }],
    controls: [],
    source: SOURCE,
  }
}

/** Ranking a stat: standard scores find the candidates, the player files supply exact per-90 values. */
export async function rankReport(p, { index, loaders }) {
  const k = index.metrics.findIndex(m => m.key === p.metric)
  const m = index.metrics[k]
  if (k < 0) return null
  const current = index.seasons.find(s => !s.complete)?.season
  const season = p.season || index.seasons.filter(s => s.complete).map(s => s.season).sort().at(-1)
  const min = season === current ? index.showMinutes : index.refMinutes
  const pool = index.players.filter(poolFilter(index, { season, leagues: p.leagues, group: p.group, maxAge: p.maxAge, minAge: p.minAge, min }))
  if (!pool.length) return { empty: `No players fit those filters in ${season}.` }
  const dir = p.least ? 1 : -1
  const byZ = pool.filter(r => r.z[k] != null).sort((a, b) => dir * ((a.z[k]) - (b.z[k])) || b.min - a.min)
  // Ties at the clipped end of the scale (±3 sd) are common at the very top: take them all.
  const cut = byZ[Math.min(byZ.length - 1, 24)]?.z[k]
  const cands = byZ.filter((r, i) => i < 25 || r.z[k] === cut).slice(0, 40)
  const raw = await Promise.all(cands.map(async r => { const pl = await (loaders.player || loadPlayer)(r.pid); const s = pl?.seasons.find(x => x.key === r.skey); return s?.v?.[k] ?? null }))
  const ranked = cands.map((r, i) => ({ r, v: raw[i] })).filter(x => x.v != null).sort((a, b) => dir * (a.v - b.v) || b.r.min - a.r.min).slice(0, 15)
  if (!ranked.length) return { empty: 'The detailed numbers for these players did not load.' }
  const unit = m.unit === '%' ? '%' : m.unit === 'per 90' ? 'per 90' : m.unit
  const f = v => `${v.toFixed(m.dp)}${m.unit === '%' ? '%' : ''}`
  const scope = [season, p.leagues?.length ? list(p.leagues.map(l => LEAGUE_SHORT[l])) : 'all five leagues', p.group ? POS_WORD[p.group] : null, p.maxAge != null ? `aged ${p.maxAge} or under` : null, `${min}+ minutes`].filter(Boolean).join(', ')
  const leader = ranked[0]
  return {
    eyebrow: 'Ranking',
    headline: `${leader.r.name} ${p.least ? 'has the fewest' : 'leads'} ${m.label.toLowerCase()}${m.unit === 'per 90' ? ' per 90' : ''} (${scope.split(', ').slice(0, 2).join(', ')})`,
    dek: `${leader.r.name} (${leader.r.club}) recorded ${f(leader.v)}${m.unit === 'per 90' ? ' per 90 minutes' : ''}. ${m.definition}`,
    assumptions: [p.season ? null : `No season named: used ${season}, the latest complete season.`, season === current ? `${season} is in progress, so the minimum is ${min} minutes and the order can still change.` : null, p.leagues?.length !== 1 ? 'Raw values across leagues are ranked together; each league’s context differs, so standard scores are shown alongside.' : null].filter(Boolean),
    confidence: { level: 'high', text: `Exact values from the data provider’s season totals, for ${pool.length.toLocaleString('en-GB')} qualifying players.` },
    blocks: [
      block.findings([`Top three: ${list(ranked.slice(0, 3).map(x => `${x.r.name} (${x.r.club}) ${f(x.v)}`))}.`, ranked[0].r.min < index.refMinutes ? `${leader.r.name} has played ${leader.r.min} minutes: a smaller sample than most.` : null, `${m.label} correlates with role: ${list(['DEF', 'MID', 'FWD'].map(g => { const n = ranked.filter(x => x.r.pos === g).length; return n ? `${n} ${POS_WORD[g]}` : null }).filter(Boolean))} in the top 15.`]),
      block.stats([{ label: 'Leader', value: short(leader.r), note: f(leader.v) }, { label: 'Qualifying players', value: pool.length.toLocaleString('en-GB'), note: `${min}+ minutes` }, { label: '15th', value: f(ranked.at(-1).v), note: short(ranked.at(-1).r) }]),
      block.figure({ type: 'ranked', items: ranked.map(x => ({ id: x.r.id, label: x.r.name, sub: sub(x.r), value: x.v, display: f(x.v), href: playerPath(x.r, x.r.skey), extra: [['Standard score', fmtZ(x.r.z[k])], ['Minutes', x.r.min.toLocaleString('en-GB')]] })), fmt: m.unit === '%' ? 'pct0' : `n${Math.min(2, m.dp)}`, unit }, {
        eyebrow: 'Top 15', title: `${m.label}${m.unit === 'per 90' ? ' per 90 minutes' : ''}`, subtitle: scope,
        explain: { measure: m.definition, population: scope, units: unit || 'count', limits: 'Per-90 rates for players with fewer minutes are noisier; the minimum keeps the smallest samples out.' },
      }),
      block.figure({ type: 'beeswarm', points: pool.filter(r => r.z[k] != null).map(r => ({ id: r.id, value: r.z[k], name: r.name, sub: sub(r) })), highlight: ranked.slice(0, 5).map(x => [x.r.id, { color: '#d28e05', label: short(x.r) }]), fmt: 'z', axisLabel: `${m.label}, against own league` }, {
        eyebrow: 'The whole field', title: 'Everyone who qualifies, on one line', subtitle: 'Each dot is a player, placed by his standard score in his own league-season. The top five are amber.',
        explain: { measure: `${m.label}, as a standard score: how many standard deviations above or below the league-season average regular.`, reading: 'The box underneath is the middle half; the line inside it is the median.', limits: 'Scores are capped at ±3 sd, so a few extreme players share the end of the scale.' },
      }),
    ],
    method: ['Candidates are found by standard score, then ranked by the exact per-90 value from each player’s season file.'],
    limits: ['League matches only.', m.key === 'goals' ? 'Goals include penalties.' : null].filter(Boolean),
    related: [`Who has the most ${m.label.toLowerCase()} in the Premier League ${season}?`, `Who was ${leader.r.name}’s closest statistical match?`, `How has ${leader.r.name} developed?`],
    links: [{ label: 'Plot this stat against any other', to: `/scout-lab/explore?x=${m.key}` }],
    controls: [
      { key: 'season', label: 'Season', value: season, options: [...new Set(index.seasons.map(s => s.season))].sort().reverse().map(s => ({ value: s, label: s })) },
      { key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, label]) => ({ value, label }))] },
      { key: 'group', label: 'Position', value: p.group ?? '', options: [{ value: '', label: 'Any' }, { value: 'DEF', label: 'Defenders' }, { value: 'MID', label: 'Midfielders' }, { value: 'FWD', label: 'Forwards' }] },
      { key: 'metric', label: 'Stat', value: p.metric, options: index.metrics.map(x => ({ value: x.key, label: x.label })) },
    ],
    source: SOURCE,
  }
}

/** The most unusual players: the average gap to their five nearest neighbours in the same population. */
export async function outlierReport(p, { index }) {
  const season = p.season || index.seasons.filter(s => s.complete).map(s => s.season).sort().at(-1)
  const pool = index.players.filter(poolFilter(index, { season, leagues: p.leagues, group: p.group, maxAge: p.maxAge }))
  if (pool.length < 10) return { empty: 'Too few players in that population to say who is unusual.' }
  const w = metricWeights(index.metrics)
  const iso = pool.map(a => {
    const d = []
    for (const b of pool) if (b !== a) d.push(cityBlock(a.z, b.z, w))
    d.sort((x, y) => x - y)
    return { r: a, gap: d.slice(0, 5).reduce((s, x) => s + x, 0) / 5 }
  }).sort((x, y) => y.gap - x.gap)
  const top = iso[0]
  const gaps = iso.map(x => x.gap).sort((a, b) => a - b)
  const { results } = nearest(index, top.r, pool.filter(x => x.pid !== top.r.pid))
  const why = standout(index, top.r, 4)
  const scope = [season, p.leagues?.length ? list(p.leagues.map(l => LEAGUE_SHORT[l])) : 'all five leagues', p.group ? POS_WORD[p.group] : null, `${index.refMinutes}+ minutes`].filter(Boolean).join(', ')
  return {
    eyebrow: 'Outliers',
    headline: `${top.r.name} was the most statistically unusual player (${scope.split(', ').slice(0, 2).join(', ')})`,
    dek: `Among ${plural(pool.length, 'regular')}, ${top.r.name}’s five closest statistical neighbours were further away than anyone else’s: an average gap of ${top.gap.toFixed(2)} standard deviations per stat, against a typical ${gaps[Math.floor(gaps.length / 2)].toFixed(2)}.`,
    assumptions: p.season ? [] : [`No season named: used ${season}, the latest complete season.`],
    confidence: { level: 'medium', text: 'Unusual is relative to this population: a different season or league can change the order. It flags a distinctive profile, not a better one.' },
    blocks: [
      block.stats([{ label: 'Most unusual', value: short(top.r), note: top.r.club }, { label: 'Gap to 5 closest', value: top.gap.toFixed(2), note: 'sd per stat' }, { label: 'Typical gap', value: gaps[Math.floor(gaps.length / 2)].toFixed(2), note: 'median player' }, { label: 'Compared', value: pool.length, note: 'regulars' }]),
      block.findings([
        `What sets ${surname(top.r.name)} apart: ${list(why.map(x => `${x.m.label.toLowerCase()} (${fmtZ(x.z)})`))}.`,
        results[0] && `Even his closest match, ${results[0].player.name}, scores only ${Math.round(results[0].score)} against the ${index.twin.self} benchmark.`,
        `Next most unusual: ${list(iso.slice(1, 4).map(x => `${x.r.name} (${x.r.club})`))}.`,
      ]),
      block.figure({ type: 'ranked', items: iso.slice(0, 12).map(x => ({ id: x.r.id, label: x.r.name, sub: sub(x.r), value: x.gap, display: x.gap.toFixed(2), href: playerPath(x.r, x.r.skey), extra: [['Position', POS_WORD[x.r.pos].slice(0, -1)]] })), fmt: 'n2', reference: gaps[Math.floor(gaps.length / 2)], referenceLabel: 'median player' }, {
        eyebrow: 'Ranked', title: 'Average gap to the five closest players', subtitle: scope,
        explain: { measure: 'For each player, the weighted average gap (in standard deviations per stat) to his five nearest neighbours in this population.', reading: 'Longer bar = fewer players like him. The dashed line is the median player.', limits: 'Unusual can mean an unusual role or a small sample of matches, as well as a unique talent.' },
      }),
      block.figure({ type: 'embedding', population: [top.r, ...pool.filter(x => x.pid !== top.r.pid)].map(popEntry), weights: w, refId: top.r.id, neighbours: results.map(r => ({ id: r.player.id, score: r.score })), metrics: index.metrics }, {
        eyebrow: 'Similarity map', title: `${surname(top.r.name)} and his nearest neighbours`, subtitle: 'Even the closest matches sit apart from him.',
        explain: { measure: 'Weighted principal components of the 23 standard scores.', limits: 'The flat map distorts distances; the ranked gaps above are calculated in full.' },
      }),
    ],
    method: ['Isolation score: mean distance to the five nearest neighbours, using the same distance as the similarity search.'],
    limits: ['Goalkeepers are not included.'],
    related: [`Who was ${top.r.name}’s closest statistical match?`, `How has ${top.r.name} developed?`, 'Which teams have the most unusual playing styles?'],
    links: [{ label: 'See player types (clusters)', to: '/scout-lab/types' }],
    controls: [
      { key: 'season', label: 'Season', value: season, options: [...new Set(index.seasons.map(s => s.season))].sort().reverse().map(s => ({ value: s, label: s })) },
      { key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, label]) => ({ value, label }))] },
      { key: 'group', label: 'Position', value: p.group ?? '', options: [{ value: '', label: 'Any' }, { value: 'DEF', label: 'Defenders' }, { value: 'MID', label: 'Midfielders' }, { value: 'FWD', label: 'Forwards' }] },
    ],
    source: SOURCE,
  }
}

/** Young players who improved most: change in performance-in-role percentile between two consecutive seasons. */
export async function improvedReport(p, { index, recruit }) {
  const seasons = [...new Set(index.seasons.filter(s => s.complete).map(s => s.season))].sort()
  const S = p.season && seasons.includes(p.season) ? p.season : seasons.at(-1)
  const prev = seasons[seasons.indexOf(S) - 1]
  const maxAge = p.maxAge ?? 23
  const best = (pid, season) => (recruit.byPlayer.get(pid) || []).filter(r => r.season === season && r.min >= index.refMinutes && r.perf != null).sort((a, b) => b.min - a.min)[0]
  const out = []
  for (const [pid] of recruit.byPlayer) {
    const now = best(pid, S)
    if (!now || now.age == null || now.age > maxAge) continue
    if (p.leagues?.length && !p.leagues.includes(now.league)) continue
    if (p.group && now.pos !== p.group) continue
    const before = best(pid, prev)
    if (!before) continue
    out.push({ now, before, d: now.perf - before.perf })
  }
  out.sort((a, b) => b.d - a.d || (a.now.id < b.now.id ? -1 : 1))
  if (!out.length) return { empty: 'No young regulars with two consecutive qualifying seasons fit those filters.' }
  const top = out.slice(0, 12)
  const roleName = r => recruit.roles[r.role]?.label?.toLowerCase() ?? 'his role'
  return {
    eyebrow: 'Development',
    headline: `${top[0].now.name} improved the most of any regular aged ${maxAge} or under, ${prev} to ${S}`,
    dek: `${top[0].now.name} (${top[0].now.club}) rose from the ${ordinal(top[0].before.perf)} to the ${ordinal(top[0].now.perf)} percentile on the key numbers of his role. ${plural(out.length, 'young regular')} had both seasons to compare.`,
    assumptions: [`“Improved” means a rise in performance in role: his percentile on the key numbers of his role (for example duels, aerials and clearances for a stopper centre-back), among that role’s regulars. Both seasons need ${index.refMinutes}+ minutes.`, p.maxAge ? null : `“Young” read as aged ${maxAge} or under in ${S}.`].filter(Boolean),
    confidence: { level: 'medium', text: 'Season-to-season changes include noise and changes of role or team. The largest rises often come from a player growing into a bigger role.' },
    blocks: [
      block.stats([{ label: 'Biggest rise', value: `+${Math.round(top[0].d)}`, note: short(top[0].now) }, { label: 'Players compared', value: out.length, note: `aged ≤ ${maxAge}` }, { label: 'Median change', value: `${out[Math.floor(out.length / 2)].d >= 0 ? '+' : ''}${Math.round(out[Math.floor(out.length / 2)].d)}`, note: 'percentile points' }]),
      block.findings(top.slice(0, 4).map(x => `${x.now.name} (${x.now.age}, ${x.now.club}): ${Math.round(x.before.perf)} → ${Math.round(x.now.perf)} as ${/^[aeiou]/.test(roleName(x.now)) ? 'an' : 'a'} ${roleName(x.now)}${x.before.club !== x.now.club ? `, after moving from ${x.before.club}` : ''}.`)),
      block.figure({ type: 'dumbbell', rows: top.map(x => ({ key: x.now.id, label: short(x.now), before: x.before.perf, after: x.now.perf, better: 'up' })), names: [prev, S], domain: [0, 100], fmt: 'n0', axisLabel: 'performance in role, percentile' }, {
        eyebrow: 'Before and after', title: `Performance in role, ${prev} → ${S}`, subtitle: 'Grey dot: last season. Green dot: this one. The figure on the right is the change in percentile points.',
        explain: { measure: 'Mean percentile on the role’s key metrics among regulars in that role (Recruitment Lab’s performance score).', population: `Regulars aged ${maxAge} or under in ${S} with ${index.refMinutes}+ minutes in both seasons.`, limits: 'A change of role between seasons changes which numbers count.' },
      }),
      block.table({ title: 'The top twelve', columns: [{ key: 'name', label: 'Player', link: 'href', subKey: 'sub' }, { key: 'role', label: 'Role' }, { key: 'change', label: 'Change', align: 'right' }],
        rows: top.map(x => ({ id: x.now.id, name: x.now.name, sub: `${x.now.club} · age ${x.now.age}`, role: recruit.roles[x.now.role]?.label ?? '–', change: `+${Math.round(x.d)}`, href: playerPath(x.now, x.now.skey) })) }),
    ],
    method: ['Performance in role is computed by the Recruitment Lab pipeline for every player-season with a role.'],
    limits: ['Only consecutive seasons in our coverage are compared.'],
    related: [`How has ${top[0].now.name} developed?`, `Who was ${top[0].now.name}’s closest statistical match in ${S}?`],
    links: [{ label: 'Younger versions of today’s stars', to: '/scout-lab/recruitment/younger' }],
    controls: [{ key: 'maxAge', label: 'Age up to', value: String(maxAge), options: [19, 20, 21, 22, 23, 24, 25].map(a => ({ value: String(a), label: String(a) })) }, { key: 'season', label: 'Season', value: S, options: seasons.slice(1).reverse().map(s => ({ value: s, label: s })) }],
    source: SOURCE,
  }
}


/** One player's statistical identity in one season: strengths, shape, output, shots. */
export async function profileReport(p, { index, loaders }) {
  const { row: R, exact } = pickRow(index, p.pid, { season: p.season })
  if (!R) return null
  const shard = await (loaders.player || loadPlayer)(R.pid)
  const S = shard?.seasons.find(s => s.key === R.skey) || null
  const pop = index.players.filter(r => r.skey === R.skey && r.min >= index.refMinutes)
  const popText = `${LEAGUE_SHORT[R.league]} ${R.season} regulars (${pop.length}, ${index.refMinutes}+ minutes)`
  const { dims, pct } = dimPercentiles(index, pop.length >= 20 ? pop : index.players.filter(r => r.season === R.season && r.min >= index.refMinutes))
  const dimPct = pct(R.z), dimZ = dimScores(R.z, index.metrics, dims)
  // A strength is a stat where he is far above his peers in the good direction.
  const good = (m, z) => z == null ? null : m.invert ? -z : z
  const ranked = index.metrics.map((m, k) => ({ m, k, g: good(m, R.z[k]), v: S?.v?.[k] ?? null, pc: S?.pct?.[k] ?? null })).filter(x => x.g != null).sort((a, b) => b.g - a.g)
  const pctGood = x => x.pc == null ? null : x.m.invert ? 100 - x.pc : x.pc
  const val = x => x.v == null ? null : `${x.v.toFixed(x.m.dp)}${x.m.unit === '%' ? '%' : x.m.unit === 'per 90' ? ' per 90' : ''}`
  const strengths = ranked.slice(0, 5), lows = ranked.slice(-2).reverse()
  const topDim = dims.map((dm, k) => ({ dm, k, pc: dimPct[k] })).filter(x => x.pc != null).sort((a, b) => b.pc - a.pc)
  const shots = S?.shots || []
  const small = R.min < index.refMinutes
  return {
    eyebrow: 'Player breakdown',
    headline: `${R.name}, ${R.season}: ${topDim[0] ? `${ordinal(topDim[0].pc)} percentile for ${topDim[0].dm.label.toLowerCase()}` : 'statistical profile'}${topDim[1] ? `, ${ordinal(topDim[1].pc)} for ${topDim[1].dm.label.toLowerCase()}` : ''}`,
    dek: `${R.name} (${R.club}, ${seasonTag(R)}, ${R.min.toLocaleString('en-GB')} minutes${R.age ? `, age ${R.age}` : ''}) against the other ${popText}. Every number is relative to that league and season.`,
    assumptions: [p.season && !exact ? `${R.name} has no ${p.season} season in our data; used ${R.season}.` : !p.season ? `Used ${R.season}, his latest complete season with ${index.refMinutes}+ minutes.` : null].filter(Boolean),
    confidence: { level: small ? 'low' : 'medium', text: small ? `Only ${R.min} minutes: percentiles from a small sample can move a long way.` : `A full season of ${R.min.toLocaleString('en-GB')} minutes, compared with ${pop.length} regulars in the same league and season.` },
    blocks: [
      block.stats([
        topDim[0] && { label: topDim[0].dm.label, value: ordinal(topDim[0].pc), note: 'percentile' },
        { label: 'Goals + assists', value: R.goals + R.assists, note: `${R.goals} g, ${R.assists} a` },
        { label: 'Minutes', value: R.min.toLocaleString('en-GB'), note: `${S?.apps ?? '–'} apps` },
        strengths[0] && { label: strengths[0].m.label, value: val(strengths[0]) ?? fmtZ(strengths[0].g), note: pctGood(strengths[0]) != null ? `${ordinal(pctGood(strengths[0]))} pct` : 'vs peers' },
      ]),
      block.findings([
        ...strengths.slice(0, 3).map(x => `${x.m.label}: ${val(x) ?? 'n/a'}${pctGood(x) != null ? `, ${ordinal(pctGood(x))} percentile` : ''} (${fmtZ(x.g)} against the league-season average regular).`),
        lows.length ? `Least of: ${list(lows.map(x => x.m.label.toLowerCase()))}, relative to peers. For many roles that is by design.` : null,
      ], 'What stands out'),
      block.figure({ type: 'fingerprint', dims, a: dimZ, names: [R.name] }, {
        eyebrow: 'Shape', title: `${surname(R.name)}’s six-dimension fingerprint`, subtitle: `Against ${popText}. Dashed ring: average regular.`,
        explain: { measure: 'Each spoke averages the standard scores of the stats in that dimension.', population: popText, limits: 'Describes how he played, not how good he is.' },
      }),
      block.figure({ type: 'ranked', items: dims.map((dm, k) => ({ id: dm.key, label: dm.label, value: dimPct[k] ?? 0, display: dimPct[k] == null ? 'n/a' : ordinal(dimPct[k]) })).sort((a, b) => b.value - a.value), fmt: 'n0', max: 100, numbered: false }, {
        eyebrow: 'Percentiles', title: 'Dimension by dimension', subtitle: `Percentile among ${popText}.`,
        explain: { measure: 'Where his dimension score ranks among the regulars of the same league-season.', units: 'Percentile, 0 to 100.' },
      }),
      block.figure({ type: 'distRows', names: [short(R)], rows: strengths.map(x => ({ key: x.m.key, label: x.m.label, values: zColumn(pop, x.k), a: R.z[x.k], fmt: 'z', invert: x.m.invert })) }, {
        eyebrow: 'Strengths', title: 'Where he sits among his peers', subtitle: `His five strongest stats against ${popText}.`,
        explain: { measure: 'Standard score against the league-season average regular.', units: 'Standard deviations; percentile on the right.' },
      }),
      shots.length >= 8 && block.figure({ type: 'shotmap', shots, name: R.name }, {
        eyebrow: 'Shot map', title: `Every ${surname(R.name)} shot, ${R.season}`, subtitle: `${shots.length} shots, ${shots.filter(s => s[3] === 'g').length} goals. Bigger dot: better chance (xG).`,
        explain: { measure: 'Shot locations from match event data.', limits: 'xG is a model estimate of chance quality.' },
      }),
    ].filter(Boolean),
    method: ['Every stat is a standard score against the regulars of the player’s own league and season; dimensions average related stats.'],
    limits: ['League matches only. Off-the-ball work, pressing and positioning aren’t in the data.'],
    related: [`Who was ${R.name}’s closest statistical match?`, `How has ${R.name} developed?`],
    links: [{ label: `${R.name}’s full profile`, to: playerPath(R, R.skey) }],
    controls: [],
    source: SOURCE,
  }
}

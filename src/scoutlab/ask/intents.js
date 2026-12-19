// The intent library. Each intent says how well a parsed question fits it (a score from the
// entities and cue words found, never an exact phrase), how to turn the parse into a plan
// (validated parameters), what data it needs, and which report builder runs it.
//
//   question → parse() → interpret() picks an intent and builds a plan → execute(plan) → report
//
// interpret() is the replaceable language layer; execute() is the analytical engine and
// accepts any plan of the same shape, so an optional model could produce plans later
// without touching the analysis. Adding a capability = one entry here plus one builder.

import { parse } from './parse'
import { atAgeReport, compareReport, developmentReport, improvedReport, outlierReport, profileReport, rankReport, similarReport } from './playerReports'
import { teamChangeReport, teamCompareReport, teamHalvesReport, teamLuckReport, teamSimilarReport, teamStyleReport, teamsUnusualReport } from './teamReports'
import { marketReport, signReport } from './recruitReports'
import { queryReport } from './query'

const has = (p, ...cues) => cues.some(c => p.cues.has(c))
const nPlayers = p => p.players.length, nClubs = p => p.clubs.length
const group = p => p.positions.length === 1 ? p.positions[0].group : null
const seasons = p => p.seasons.map(s => s.label)
const teamish = p => has(p, 'team') || (nClubs(p) > 0 && nPlayers(p) === 0)

export const INTENTS = [
  {
    key: 'player.atAge', label: 'Same age, same profile', needs: ['index'], run: atAgeReport,
    score: p => nPlayers(p) >= 1 && p.age != null ? 3 + has(p, 'similar', 'version') : 0,
    plan: p => ({ pid: p.players[0].person.pid, age: p.age, leagues: p.leagues }),
  },
  {
    key: 'player.compare', label: 'Head to head', needs: ['index'], run: compareReport,
    score: p => nPlayers(p) >= 2 ? 2.5 + has(p, 'compare') - (p.age != null ? 2 : 0) : 0,
    plan: p => ({ pids: p.players.slice(0, 2).map(x => x.person.pid), season: seasons(p)[0] ?? null }),
  },
  {
    key: 'player.similar', label: 'Player similarity', needs: ['index'], run: similarReport,
    score: p => nPlayers(p) >= 1 && !teamish(p) ? (has(p, 'similar') ? 3 : 0) + (nPlayers(p) === 1 ? 0.5 : -1) : 0,
    plan: p => ({ pid: p.players[0].person.pid, season: seasons(p)[0] ?? null, leagues: p.leagues, group: group(p), maxAge: p.maxAge }),
  },
  {
    key: 'player.development', label: 'Development', needs: ['index'], run: developmentReport,
    score: p => nPlayers(p) === 1 ? (has(p, 'develop') ? 3 : 1) - (has(p, 'similar') ? 1.5 : 0) : 0,
    plan: p => ({ pid: p.players[0].person.pid }),
  },
  {
    key: 'player.profile', label: 'Player breakdown', needs: ['index'], run: profileReport,
    score: p => nPlayers(p) === 1 && has(p, 'profile') ? 3.3 - (has(p, 'similar') ? 2 : 0) : 0,
    plan: p => ({ pid: p.players[0].person.pid, season: seasons(p)[0] ?? null }),
  },
  {
    key: 'team.compare', label: 'Team comparison', needs: ['teams'], run: teamCompareReport,
    score: p => nClubs(p) >= 2 && nPlayers(p) === 0 ? 3 + has(p, 'compare') : 0,
    plan: p => ({ tids: p.clubs.slice(0, 2).map(x => x.club.id), seasons: seasons(p) }),
  },
  {
    key: 'players.improved', label: 'Most improved', needs: ['index', 'recruit'], run: improvedReport,
    score: p => nPlayers(p) === 0 && nClubs(p) === 0 && has(p, 'develop') && (has(p, 'most') || has(p, 'young')) ? 3 + has(p, 'young') : 0,
    plan: p => ({ season: seasons(p)[0] ?? null, maxAge: p.maxAge ?? (has(p, 'young') ? 23 : null), leagues: p.leagues, group: group(p) }),
  },
  {
    key: 'players.rank', label: 'Ranking', needs: ['index'], run: rankReport,
    score: p => nPlayers(p) === 0 && p.metrics.length >= 1 && !teamish(p) ? 2 + has(p, 'most', 'least') : 0,
    plan: p => ({ metric: p.metrics[0], season: seasons(p)[0] ?? null, leagues: p.leagues, group: group(p), maxAge: p.maxAge, minAge: p.minAge, least: has(p, 'least') }),
  },
  {
    key: 'players.outlier', label: 'Outliers', needs: ['index'], run: outlierReport,
    score: p => nPlayers(p) === 0 && has(p, 'unusual') && !teamish(p) ? 3 + has(p, 'player') : 0,
    plan: p => ({ season: seasons(p)[0] ?? null, leagues: p.leagues, group: group(p), maxAge: p.maxAge }),
  },
  {
    key: 'market.value', label: 'Market', needs: ['index', 'recruit'], run: marketReport,
    score: p => has(p, 'value') && nClubs(p) === 0 ? 3 + has(p, 'outperform', 'most') : 0,
    plan: p => ({ leagues: p.leagues, group: group(p), maxAge: p.maxAge ?? (has(p, 'young') ? 23 : null), budget: p.budget, overvalued: /overvalued|overpriced/.test(p.raw.toLowerCase()) }),
  },
  {
    key: 'teams.unusual', label: 'Unusual styles', needs: ['teams'], run: teamsUnusualReport,
    score: p => has(p, 'unusual') && teamish(p) && nClubs(p) === 0 ? 3.5 : 0,
    plan: p => ({ seasons: seasons(p), leagues: p.leagues }),
  },
  {
    key: 'teams.luck', label: 'Expected goals', needs: ['teams'], run: teamLuckReport,
    score: p => has(p, 'expected') && nClubs(p) === 0 && nPlayers(p) === 0 ? 3 + has(p, 'team') : 0,
    plan: p => ({ seasons: seasons(p), leagues: p.leagues, over: /overperform|outperform|lucky|luckiest/.test(p.raw.toLowerCase()) && !/underperform|unlucky/.test(p.raw.toLowerCase()) }),
  },
  {
    key: 'team.halves', label: 'Start and finish', needs: ['teams'], run: teamHalvesReport,
    score: p => nClubs(p) >= 1 && has(p, 'halves') && p.seasons.length < 2 ? 3.6 : 0,
    plan: p => ({ tid: p.clubs[0].club.id, seasons: seasons(p) }),
  },
  {
    key: 'team.change', label: 'What changed', needs: ['teams'], run: teamChangeReport,
    score: p => nClubs(p) >= 1 && nPlayers(p) === 0 ? (has(p, 'why', 'change') ? 3 : 0) + (p.seasons.length >= 2 ? 1 : 0) - (has(p, 'sign') ? 3 : 0) : 0,
    plan: p => ({ tid: p.clubs[0].club.id, seasons: seasons(p) }),
  },
  {
    key: 'team.similar', label: 'Team similarity', needs: ['teams'], run: teamSimilarReport,
    score: p => nClubs(p) >= 1 && nPlayers(p) === 0 && has(p, 'similar') ? 3.2 : 0,
    plan: p => ({ tid: p.clubs[0].club.id, seasons: seasons(p), peak: has(p, 'peak'), leagues: p.leagues }),
  },
  {
    key: 'recruit.sign', label: 'Recruitment', needs: ['index', 'recruit', 'teams'], run: signReport,
    score: p => nClubs(p) >= 1 && has(p, 'sign') ? 3.4 + (p.positions.length ? 0.5 : 0) : 0,
    plan: p => ({ tid: p.clubs[0].club.id, families: p.positions.flatMap(x => x.families), areaLabel: p.positions[0]?.label ?? null, budget: p.budget, maxAge: p.maxAge ?? (has(p, 'young') ? 23 : null) }),
  },
  {
    key: 'team.style', label: 'Playing style', needs: ['teams'], run: teamStyleReport,
    score: p => nClubs(p) >= 1 && nPlayers(p) === 0 ? 1 + (has(p, 'style') ? 1.5 : 0) + (has(p, 'scoring') ? 1.5 : 0) : 0,
    plan: p => ({ tid: p.clubs[0].club.id, seasons: seasons(p), peak: has(p, 'peak'), scoring: has(p, 'scoring'), noNine: /without (a )?(traditional |real |proper |recognised |recognized )?(number 9|no 9|nine|striker|centre forward)/.test(p.raw.toLowerCase().replace(/[-.]/g, ' ')) }),
  },
  {
    // The general filter-and-rank. The rule-based reader never picks it (score 0): plans for it
    // come from the AI reading of a question (ai.js, local test phase).
    key: 'players.query', label: 'Custom query', needs: ['index', 'recruit'], run: queryReport,
    score: () => 0,
    plan: () => ({}),
  },
]
export const INTENT_BY_KEY = Object.fromEntries(INTENTS.map(i => [i.key, i]))

const EXAMPLES = [
  'Who was Neymar’s closest statistical match in 2025/26?', 'Who played most like Salah at 23?', 'Which players are performing best relative to their estimated market value?',
  'Which teams have the most unusual playing styles?', 'Why has Manchester City’s performance changed between 2024/25 and 2025/26?', 'Who should Manchester United sign to improve their midfield?',
]

/**
 * Question to plan. `context` is the previous plan, for follow-ups such as "what about Saka?"
 * or "and in 2023/24?". Returns { plan } or { unanswerable } with an honest explanation.
 */
export function interpret(text, catalog, context = null) {
  const p = parse(text, catalog)
  if (p.unsupported) return { parsed: p, unanswerable: { reason: p.unsupported.reason, suggestions: suggestFor(p) } }
  const scored = INTENTS.map(i => ({ i, s: i.score(p) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s)
  const followUp = context && (has(p, 'followup') || p.raw.trim().split(/\s+/).length <= 5) && (!scored.length || scored[0].s < 2.5)
  if (followUp) {
    const merged = mergeFollowUp(context, p)
    if (merged) return { parsed: p, plan: merged, followUp: true }
  }
  if (!scored.length || scored[0].s < 1) {
    if (p.unknown.length) return { parsed: p, unanswerable: { reason: `We couldn’t find ${p.unknown.map(u => `“${u}”`).join(' or ')} in our data. Scout Lab covers outfield players and clubs in the Premier League since 2015/16 and La Liga, Serie A, the Bundesliga and Ligue 1 since 2020/21, for players with 600+ league minutes in a season.`, suggestions: suggestFor(p) } }
    return { parsed: p, unanswerable: { reason: unknownIntentReason(p), suggestions: suggestFor(p) } }
  }
  const best = scored[0].i
  const plan = { intent: best.key, params: best.plan(p), assumptions: [...p.assumptions, ...ambiguityNotes(p)] }
  const alternatives = scored.slice(1, 3).filter(x => x.s >= scored[0].s - 0.5).map(x => x.i.key)
  return { parsed: p, plan, alternatives }
}

function ambiguityNotes(p) {
  return p.players.filter(x => x.alternatives.length && x.how === 'surname').map(x => `“${x.text}” read as ${x.person.name} (the most-capped player of that name in our data); you might mean ${x.alternatives.map(a => a.name).join(' or ')}. Use a full name to choose.`)
}

/** Reuse the previous question's analysis with the new entities. */
function mergeFollowUp(prev, p) {
  const params = { ...prev.params }
  let changed = false
  if (p.players.length) {
    if ('pid' in params) { params.pid = p.players[0].person.pid; changed = true }
    if ('pids' in params) { params.pids = [params.pids[0], p.players[0].person.pid]; changed = true }
  }
  if (p.clubs.length && 'tid' in params) { params.tid = p.clubs[0].club.id; changed = true }
  if (p.seasons.length) { if ('seasons' in params) params.seasons = p.seasons.map(s => s.label); else params.season = p.seasons[0].label; changed = true }
  if (p.leagues.length) { params.leagues = p.leagues; changed = true }
  if (p.age != null && 'age' in params) { params.age = p.age; changed = true }
  if (p.maxAge != null) { params.maxAge = p.maxAge; changed = true }
  if (p.positions.length) { if ('group' in params) params.group = p.positions[0].group; if ('families' in params) params.families = p.positions.flatMap(x => x.families); changed = true }
  if (p.metrics.length && 'metric' in params) { params.metric = p.metrics[0]; changed = true }
  return changed ? { intent: prev.intent, params, assumptions: [`Follow-up: same analysis as before, with the new ${[p.players.length && 'player', p.clubs.length && 'club', p.seasons.length && 'season', p.leagues.length && 'league', (p.positions.length || p.metrics.length) && 'filter'].filter(Boolean).join(', ')}.`, ...p.assumptions] } : null
}

function unknownIntentReason(p) {
  if (p.players.length && p.clubs.length) return 'That question mixes a player and a club in a way we can’t turn into an analysis yet. Try asking about one of them.'
  if (p.metrics.length || p.teamMetrics.length) return 'We recognised the stat but not what you wanted done with it. Try “Who has the most … in …?” or name a player or team.'
  return 'We couldn’t match that to an analysis we can run on the data. Questions work best when they name a player, a team, a season or a stat.'
}

function suggestFor(p) {
  const out = []
  const pl = p.players[0]?.person, cl = p.clubs[0]?.club
  if (pl) out.push(`Who was ${pl.name}’s closest statistical match?`, `How has ${pl.name} developed?`)
  if (cl) out.push(`How do ${cl.name} play?`, `Who should ${cl.name} sign?`)
  for (const e of EXAMPLES) if (out.length < 4 && !out.includes(e)) out.push(e)
  return out.slice(0, 4)
}

/** Run a plan: load what it needs, then call its builder. Loaders are injected (browser or tests). */
export async function execute(plan, ctx) {
  const intent = INTENT_BY_KEY[plan.intent]
  if (!intent) return { unanswerable: { reason: 'Unknown analysis.', suggestions: EXAMPLES.slice(0, 4) } }
  const data = await ctx.load(intent.needs)
  const report = await intent.run(plan.params, { ...data, loaders: ctx.loaders })
  if (!report) return { unanswerable: { reason: 'We couldn’t find the player or club in that question in our data.', suggestions: EXAMPLES.slice(0, 4) } }
  if (report.empty) return { unanswerable: { reason: report.empty, suggestions: EXAMPLES.slice(0, 4) } }
  return { report: { ...report, intent: intent.key, intentLabel: intent.label, assumptions: [...(plan.assumptions || []), ...(report.assumptions || [])] } }
}

export { EXAMPLES }

// The AI reading of a question (test phase, local only). A language model reads the question
// and returns a structured reading: which analysis, which players, clubs, seasons, filters.
// It never sees the data and never produces a number. planFromAi() turns that reading into
// the same plan the rule-based parser makes, with every name resolved against our own
// catalogue, and the analytical engine runs it exactly as it runs any other plan.
//
// Used only by the dev server (scripts/scout-lab/ask-ai-dev.mjs, `npm run dev:ask-ai`) and the
// evaluation script; nothing here calls a model, and production never loads it.

import { parse } from './parse'
import { POSITION_WORDS, UNSUPPORTED } from './lexicon'
import { BASIC, validateQuery } from './query'
import { INTENT_BY_KEY } from './intents'

const LEAGUES = ['PL', 'LL', 'SA', 'BL', 'L1']
const POSITIONS = ['defender', 'centre-back', 'full-back', 'midfielder', 'defensive midfield', 'attacking midfield', 'winger', 'striker', 'forward']
const FLAGS = ['young', 'peak', 'scoring', 'overvalued', 'overperform', 'without a striker']

/** What each analysis is for, and which fields of the reading it uses. */
export const INTENT_GUIDE = [
  ['player.similar', 'Players statistically closest to one player (one season). "Who plays like Rodri?", "a cheaper Saka", "Messi\'s heir".', 'players[1], seasons[0]?, leagues?, position?, maxAge?'],
  ['player.atAge', 'Players who at a given age played like a player did at that age. "Who played most like Salah at 23?"', 'players[1], age'],
  ['player.compare', 'Head-to-head of two players. "Saka or Foden?", "compare Kane and Haaland in 2022/23".', 'players[2], seasons[0]?'],
  ['player.development', 'How one player\'s numbers changed over his seasons.', 'players[1]'],
  ['player.profile', 'A breakdown of one player: strengths, weaknesses, style. "Tell me about Wirtz", "how good is Yamal?"', 'players[1], seasons[0]?'],
  ['players.rank', 'Who has the most (or least) of ONE stat, with only season/league/position/age filters.', 'metric, least?, seasons[0]?, leagues?, position?, minAge?, maxAge?'],
  ['players.improved', 'Players whose numbers improved most from one season to the next.', 'seasons[0]?, leagues?, position?, maxAge?, flags:young?'],
  ['players.outlier', 'The most statistically unusual players.', 'seasons[0]?, leagues?, position?, maxAge?'],
  ['market.value', 'Players performing best (or worst: flags overvalued) relative to their estimated market value; bargains.', 'leagues?, position?, maxAge?, budget?, flags?'],
  ['teams.unusual', 'Teams with the most unusual playing styles.', 'seasons?, leagues?'],
  ['teams.luck', 'Teams over- or under-performing their expected goals (flags overperform for luckiest).', 'seasons?, leagues?, flags?'],
  ['team.style', 'How one club plays.', 'clubs[1], seasons?, flags: peak/scoring/without a striker?'],
  ['team.change', 'Why a club\'s performance changed between seasons.', 'clubs[1], seasons[2]?'],
  ['team.halves', 'A club\'s first half of a season against its second half.', 'clubs[1], seasons[0]?'],
  ['team.similar', 'Teams that played most like one club.', 'clubs[1], seasons?, leagues?, flags:peak?'],
  ['team.compare', 'Two clubs side by side.', 'clubs[2], seasons?'],
  ['recruit.sign', 'Who a club should sign, optionally for one position and budget.', 'clubs[1], position?, budget?, maxAge?'],
]

/** The JSON shape the model must return. */
export function aiSchema(meta) {
  const metricKeys = meta.metrics.map(m => m.key)
  const fields = [...metricKeys, ...Object.keys(BASIC)]
  const seasonLabels = [...new Set(meta.seasons.map(s => s.season))].sort()
  return {
    type: 'object', additionalProperties: false, required: ['mode', 'reading'],
    properties: {
      mode: { enum: ['report', 'query', 'unsupported'] },
      reading: { type: 'string', description: 'One short plain-English sentence saying how you read the question.' },
      reason: { type: 'string', description: 'mode unsupported only: why the data cannot answer it.' },
      intent: { enum: INTENT_GUIDE.map(i => i[0]) },
      players: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      clubs: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      seasons: { type: 'array', items: { enum: [...seasonLabels, 'any'] }, maxItems: 2 },
      leagues: { type: 'array', items: { enum: LEAGUES } },
      position: { enum: POSITIONS },
      age: { type: 'integer' }, minAge: { type: 'integer' }, maxAge: { type: 'integer' },
      budget: { type: 'number', description: 'Euros.' },
      metric: { enum: metricKeys },
      least: { type: 'boolean' },
      flags: { type: 'array', items: { enum: FLAGS } },
      where: { type: 'array', maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['field', 'op', 'value'], properties: { field: { enum: fields }, op: { enum: ['abovePct', 'belowPct', 'atLeast', 'atMost'] }, value: { type: 'number' } } } },
      rank: { type: 'object', additionalProperties: false, required: ['fields'], properties: { fields: { type: 'array', items: { enum: fields }, minItems: 1, maxItems: 4 }, dir: { enum: ['high', 'low'] } } },
      minMinutes: { type: 'integer' },
      limit: { type: 'integer' },
    },
  }
}

/** The instructions the model reads before every question. Stable text, so it caches. */
export function aiPrompt(meta) {
  const seasons = [...new Set(meta.seasons.map(s => s.season))].sort()
  const current = meta.seasons.find(s => !s.complete)?.season
  return `You turn football questions into a structured reading for Scout Lab, a statistics tool. You never answer the question yourself and never state numbers: an analytics engine runs your reading on the data.

DATA COVERAGE
- Men's league matches only: Premier League (PL) from 2015/16; La Liga (LL), Serie A (SA), Bundesliga (BL), Ligue 1 (L1) from 2020/21. Seasons available: ${seasons[0]} to ${seasons.at(-1)}. ${current} is in progress; the latest complete season is used when none is named.
- Outfield players and clubs. Per player-season: club, league, position (DEF, MID, FWD), age, minutes, appearances, goals, assists, and 23 stats each as a per-90 rate or percentage and as a standard score within his league-season. Estimated market values exist for the market and recruitment analyses.
- Not in the data: ${UNSUPPORTED.map(u => u.words.slice(0, 3).join('/')).join('; ')}; nationality filters; individual matches.

THE 23 STATS (field keys)
${meta.metrics.map(m => `- ${m.key}: ${m.label} (${m.unit || 'score'}). ${m.definition}`).join('\n')}
EXTRA FIELDS (exact numbers, use atLeast/atMost only)
${Object.entries(BASIC).map(([k, b]) => `- ${k}: ${b.label}`).join('\n')}

TWO WAYS TO ANSWER
1. mode "report": one of these ready-made analyses fits the question. Prefer this whenever one fits.
${INTENT_GUIDE.map(([k, use, f]) => `- ${k}: ${use} Uses: ${f}.`).join('\n')}
2. mode "query": a custom filter-and-rank over player-seasons, for anything else about players: several conditions, combinations of stats, thresholds, clubs, "any season" records.
   - where: conditions. abovePct/belowPct take a percentile 0-100 among the players asked about (abovePct 80 = top 20%). atLeast/atMost take an exact number and only work with the extra fields.
   - clubs: limit to players at these clubs (e.g. "Arsenal players with the most touches").
   - minAge/maxAge/minMinutes: who is asked about ("under 23" is maxAge 22).
   - rank.fields: one stat ranks by its exact value; two to four rank by their combined percentile. dir "low" for least/fewest. Totals (goals_total, assists_total, contributions_total) can be ranked here; players.rank takes only the 23 stats.
   - Percentiles describe the raw amount: "rarely dispossessed" is dispossessed belowPct 30; "rarely dribbled past" is dribbled_past belowPct 30; "few fouls" is fouls belowPct 30.
   - "a lot of"/"high" ≈ abovePct 75; "elite"/"among the best" ≈ abovePct 90; "low"/"rarely" ≈ belowPct 30.
   - seasons ["any"] searches every complete season (record-style questions: "best single season ever for key passes").
   - "young" ≈ maxAge 23 unless an age is given. "Wingers" → position winger, etc.
3. mode "unsupported": the data cannot answer (topics listed as not in the data, predictions, opinions with no statistical reading, other sports or leagues). Give reason in one or two sentences and suggest what Scout Lab can show instead.

RULES
- Names: copy player and club names as the user wrote them, corrected to the usual full spelling (e.g. "Man Utd" → "Manchester United", "KDB" → "Kevin De Bruyne").
- Seasons as "YYYY/YY" ("last season" relative to ${current} is ${seasons.filter(s => s !== current).at(-1)}; "this season" is ${current}).
- Fill only the fields the question supports; leave the rest out.
- reading: one sentence, e.g. "Serie A midfielders aged 23 or under in 2024/25 with many key passes who are rarely dispossessed, ranked by key passes."
- "Who is better, X or Y" is player.compare. "Best player" with no stat is a query ranked by a blend (e.g. goals, key_passes, dribbles for attackers) and the reading must say the blend is a choice.`
}

/**
 * The model's reading → a plan for execute(), or an honest refusal.
 * Returns { plan, chips, reading } | { unanswerable: { reason } }.
 */
export function planFromAi(ai, question, catalog, index) {
  if (!ai || typeof ai !== 'object') return { unanswerable: { reason: 'The AI reading came back empty.' } }
  if (ai.mode === 'unsupported') return { unanswerable: { reason: ai.reason || 'The data can’t answer that.' }, reading: ai.reading }

  const notes = []
  const players = [], clubs = [], missing = []
  for (const name of ai.players || []) {
    const hit = parse(name, catalog).players[0]
    if (hit) { players.push({ person: hit.person, how: 'name', alternatives: [], text: name }); if (!sameName(hit.person.name, name)) notes.push(`AI named “${name}”: read as ${hit.person.name}.`) } else missing.push(name)
  }
  for (const name of ai.clubs || []) {
    const hit = parse(name, catalog).clubs[0]
    if (hit) clubs.push({ club: hit.club, text: name }); else missing.push(name)
  }
  if (missing.length) return { unanswerable: { reason: `We couldn’t find ${missing.map(m => `“${m}”`).join(' or ')} in Scout Lab’s data (top-five-league outfield players and clubs).` }, reading: ai.reading }

  const seasonList = (ai.seasons || []).filter(s => s !== 'any')
  const positions = ai.position && POSITION_WORDS[ai.position] ? [{ ...POSITION_WORDS[ai.position] }] : []

  // A ranking of a total (goals + assists…) or with extra conditions is a custom query.
  if (ai.mode === 'report' && ai.intent === 'players.rank' && (!ai.metric || ai.where?.length || ai.clubs?.length)) {
    ai = { ...ai, mode: 'query', rank: ai.rank?.fields?.length ? ai.rank : ai.metric ? { fields: [ai.metric], dir: ai.least ? 'low' : 'high' } : ai.rank }
    if (!ai.rank?.fields?.length) return { unanswerable: { reason: 'A ranking needs a stat to rank by.' }, reading: ai.reading }
  }

  if (ai.mode === 'query') {
    // Age and minutes describe who is asked about, so they narrow the group before any
    // percentile is taken, whichever way the reading expressed them.
    const where = [], base = { minAge: ai.minAge ?? null, maxAge: ai.maxAge ?? null, minMinutes: ai.minMinutes ?? null }
    for (const c of ai.where || []) {
      if (c.field === 'age' && c.op === 'atMost') base.maxAge = Math.min(base.maxAge ?? 99, c.value)
      else if (c.field === 'age' && c.op === 'atLeast') base.minAge = Math.max(base.minAge ?? 0, c.value)
      else if (c.field === 'minutes' && c.op === 'atLeast') base.minMinutes = Math.max(base.minMinutes ?? 0, c.value)
      else where.push(c)
    }
    const params = {
      season: ai.seasons?.[0] ?? null, leagues: ai.leagues || [], group: positions[0]?.group ?? null,
      // A specific role (full-back, winger…) narrows to that role; defender/midfielder/forward don't.
      families: positions[0] && !['defender', 'midfielder', 'forward'].includes(ai.position) ? positions[0].families : [],
      minAge: base.minAge, maxAge: base.maxAge ?? (ai.flags?.includes('young') && base.minAge == null ? 23 : null),
      clubs: clubs.map(c => c.club.name), minMinutes: base.minMinutes,
      where, rank: ai.rank?.fields?.length ? { fields: ai.rank.fields, dir: ai.rank.dir || 'high' } : null, limit: ai.limit ?? null,
    }
    const bad = validateQuery(params, index)
    if (bad.length) return { unanswerable: { reason: `The AI reading asked for something the engine can’t run: ${bad.join(', ')}.` }, reading: ai.reading }
    return { plan: { intent: 'players.query', params, assumptions: notes }, reading: ai.reading }
  }

  // A ready-made analysis: build the same parse the rule-based reader would, then let the
  // intent's own plan() turn it into parameters.
  const intent = INTENT_BY_KEY[ai.intent]
  if (!intent || ai.intent === 'players.query') return { unanswerable: { reason: 'The AI picked an analysis Scout Lab doesn’t have.' }, reading: ai.reading }
  if (ai.intent.startsWith('player.') && players.length < (ai.intent === 'player.compare' ? 2 : 1)) return { unanswerable: { reason: ai.intent === 'player.compare' ? 'A comparison needs two players we can find.' : 'That analysis needs a player we can find.' }, reading: ai.reading }
  if ((ai.intent.startsWith('team.') || ai.intent === 'recruit.sign') && clubs.length < (ai.intent === 'team.compare' ? 2 : 1)) return { unanswerable: { reason: 'That analysis needs a club we can find.' }, reading: ai.reading }
  if (ai.intent === 'players.rank' && !ai.metric) return { unanswerable: { reason: 'A ranking needs one stat.' }, reading: ai.reading }
  const flags = new Set(ai.flags || [])
  const p = {
    raw: [question, flags.has('overvalued') ? 'overvalued' : '', flags.has('overperform') ? 'overperform' : '', flags.has('without a striker') ? 'without a striker' : ''].join(' '),
    players, clubs, seasons: seasonList.map(label => ({ label, start: +label.slice(0, 4) })), leagues: ai.leagues || [], positions,
    age: ai.age ?? null, minAge: ai.minAge ?? null, maxAge: ai.maxAge ?? null, budget: ai.budget ?? null,
    metrics: ai.metric ? [ai.metric] : [], teamMetrics: [], unknown: [], assumptions: [],
    cues: new Set([ai.least && 'least', flags.has('young') && 'young', flags.has('peak') && 'peak', flags.has('scoring') && 'scoring', flags.has('overperform') && 'outperform'].filter(Boolean)),
  }
  return { plan: { intent: ai.intent, params: intent.plan(p), assumptions: notes }, reading: ai.reading }
}

const fold = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const sameName = (a, b) => fold(a).includes(fold(b)) || fold(b).includes(fold(a))

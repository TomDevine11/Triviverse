// Storyboards: a report from the Ask engine becomes a sequence of scenes.
//
//   context → plan → execute (the Ask engine, unchanged) → report → buildStoryboard → scenes
//
// Every number on screen comes from the report, which comes from the data. The rules here
// only choose, order and phrase: a hook asks the question the report answers, the discovery
// is the report's own headline, the evidence is the report's own charts, and the closing
// line restates the report's confidence and limits. Template wording is limited to
// framing that is true of the method itself ("how they played, not who is better").
//
// Each scene says what kind of claim it carries: measured (counted in matches), derived
// (calculated from measured numbers: percentiles, similarity), modelled (an estimate from a
// model: market value, expected goals) or interpretation (what the numbers mean).

import { toVisual } from './visuals'

export const SCENE_KINDS = {
  hook: { label: 'Hook', eyebrow: '' },
  context: { label: 'Context', eyebrow: 'The question' },
  method: { label: 'Method', eyebrow: 'How it works' },
  discovery: { label: 'Discovery', eyebrow: 'The finding' },
  evidence: { label: 'Evidence', eyebrow: 'The evidence' },
  interpretation: { label: 'Interpretation', eyebrow: 'What it means' },
  conclusion: { label: 'Conclusion', eyebrow: '' },
}

export const CLAIMS = {
  measured: 'Measured: counted in league matches',
  derived: 'Derived: calculated from measured stats',
  modelled: 'Modelled: an estimate, not a fact',
  interpretation: 'Interpretation of the numbers',
}

export const TEMPLATES = {
  'player-breakdown': { label: 'Player breakdown', intents: ['player.profile', 'player.development'], prefer: ['fingerprint', 'distRows', 'shotmap', 'ranked', 'multiples', 'trajectory'] },
  'player-comparison': { label: 'Player comparison', intents: ['player.compare', 'player.similar', 'player.atAge'], prefer: ['embedding', 'fingerprint', 'distRows', 'parallel', 'ranked'] },
  'team-identity': { label: 'Team identity', intents: ['team.style', 'team.compare', 'team.similar', 'team.change', 'team.halves'], prefer: ['fingerprint', 'dumbbell', 'trajectory', 'stylemap', 'shotmap', 'ranked', 'distRows', 'scatter'] },
  recruitment: { label: 'Recruitment discovery', intents: ['recruit.sign', 'market.value', 'players.improved'], prefer: ['ranked', 'scatter', 'beeswarm', 'fingerprint'] },
  'data-story': { label: 'Data story', intents: ['teams.unusual', 'teams.luck', 'players.rank', 'players.outlier'], prefer: ['stylemap', 'scatter', 'beeswarm', 'ranked', 'embedding', 'trajectory'] },
}
export const templateFor = intent => Object.entries(TEMPLATES).find(([, t]) => t.intents.includes(intent))?.[0] ?? 'data-story'

// ── Words ──────────────────────────────────────────────────────────────────────────────

// Sentence ends are a stop followed by a space and a capital (or the end): "0.39 sd" is not one.
const sentences = text => String(text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"‘(])/).map(s => s.trim()).filter(Boolean)
/** Whole sentences up to about `words` words: never cut a claim in half. */
export function brief(text, words = 28) {
  const out = []
  let n = 0
  for (const s of sentences(text)) {
    const k = s.split(/\s+/).length
    if (out.length && n + k > words) break
    out.push(s); n += k
  }
  return out.join(' ')
}
const wordCount = t => String(t ?? '').split(/\s+/).filter(Boolean).length
const surname = n => String(n ?? '').trim().split(/\s+/).at(-1)
const endStop = t => { const s = String(t ?? '').trim(); return !s || /[.!?]$/.test(s) ? s : `${s}.` }

/** A scene long enough to read (or speak) its words at a comfortable pace. */
export function durationFor(kind, words) {
  const base = { hook: 3, context: 4.5, method: 5, discovery: 5, evidence: 6, interpretation: 5.5, conclusion: 4 }[kind] ?? 5
  // About 3 words a second (a brisk narration pace), plus a beat to land.
  return Math.min(kind === 'evidence' ? 9 : 8, Math.max(base, Math.round((words / 3 + 1) * 2) / 2))
}

function hookFor(intent, s, plan, report) {
  const A = s.a, B = s.b, T = s.team, T2 = s.team2
  switch (intent) {
    case 'player.profile': return `What makes ${A} different?`
    case 'player.development': return `How has ${A} changed?`
    case 'player.similar': return `Who plays most like ${A}?`
    case 'player.atAge': return `Who played like ${A} at ${plan.params.age}?`
    case 'player.compare': return `${surname(A)} v ${surname(B)}: how alike are they really?`
    case 'team.style': return plan.params.scoring || plan.params.noNine ? `Where do ${T}’s goals come from?` : `How do ${T} actually play?`
    case 'team.compare': return `${T} v ${T2}: what really separates them?`
    case 'team.similar': return `Which teams play most like ${T}?`
    case 'team.change': return `What changed at ${T}?`
    case 'team.halves': return `${T}: a season of two halves?`
    case 'teams.unusual': return 'The most unusual playing styles in Europe’s top five leagues'
    case 'teams.luck': return plan.params.over ? 'Which teams are scoring more than their chances suggest?' : 'Which teams deserve better results?'
    case 'recruit.sign': return `Who should ${T} sign?`
    case 'market.value': return plan.params.overvalued ? 'The players valued well above their output' : 'The players the market may be underrating'
    case 'players.improved': return 'Which players have improved the most?'
    case 'players.outlier': return 'Who are the most unusual players in the data?'
    case 'players.rank': return `Who leads the way: ${report.blocks.find(b => b.kind === 'figure')?.title?.toLowerCase() ?? 'the numbers'}?`
    default: return report.headline
  }
}

function titleFor(intent, s, hook) {
  switch (intent) {
    case 'player.profile': return `${s.a}: a statistical breakdown`
    case 'player.development': return `${s.a}, season by season`
    case 'player.compare': return `${s.a} v ${s.b}`
    case 'team.style': return `${s.team}: the style in numbers`
    case 'team.compare': return `${s.team} v ${s.team2}`
    default: return hook
  }
}

function closingFor(intent, s) {
  if (['player.similar', 'player.atAge'].includes(intent)) return 'The closest statistical match. Not a guarantee.'
  if (intent === 'player.compare') return 'How they played. Not who is better.'
  if (['player.profile', 'player.development'].includes(intent)) return `${s.a}, in numbers.`
  if (intent === 'recruit.sign') return 'A shortlist to start scouting. Not a verdict.'
  if (intent === 'market.value') return 'A gap worth a second look. Not a verdict.'
  if (intent.startsWith('team')) return s.team ? `${s.team}’s football, in numbers.` : 'Style, in numbers.'
  return 'Every number from the data.'
}

/** The method scene: a short sentence and three steps, true of the analysis that ran. */
function methodFor(intent, counts) {
  const m = counts.metrics, tm = counts.teamMetrics
  if (intent === 'market.value') return { text: 'A cross-validated model learns what players with similar output, age, league, role and contract are usually valued at. The gap is the estimated value against that typical figure.', steps: ['Output, age, league, role', 'Model: the typical value', 'Gap: estimate v typical'], claim: 'modelled' }
  if (intent === 'recruit.sign') return { text: 'The squad audit finds the weakest first choice. Candidates are scored on role fit, performance in role, age, estimated value and how alike their team plays.', steps: ['Squad audit finds the gap', 'Every top-five player scored', 'Fit · level · age · value'], claim: 'derived' }
  if (intent === 'players.improved') return { text: `Each player’s performance in role is compared with his previous season, against the same league’s regulars.`, steps: ['Performance in role', 'This season v last', 'Biggest gains ranked'], claim: 'derived' }
  if (intent === 'teams.luck') return { text: 'Expected goals estimate how many goals a team’s chances were worth. Comparing them with actual goals shows where finishing and goalkeeping swung results.', steps: ['Every shot’s chance quality', 'Expected goals for and against', 'Actual v expected'], claim: 'modelled' }
  if (intent.startsWith('team')) return { text: `Team Lab describes every team-season with ${tm} style measures, each scored against the rest of its own league that season, then grouped into six dimensions.`, steps: [`${tm} style measures`, 'Scored against own league', 'Six style dimensions'], claim: 'derived' }
  if (['player.similar', 'player.atAge', 'player.compare'].includes(intent)) return { text: `Every player-season is described by ${m} stats, each measured against the regulars of its own league and season. Similarity compares all ${m} at once: 100 would be identical.`, steps: [`${m} stats per season`, 'Scored against own league', 'Match score out of 100'], claim: 'derived' }
  if (intent.startsWith('player')) return { text: `Every stat is measured against the regulars of the same league and season, so a number means "how unusual for his league", not a raw count.`, steps: [`${m} stats per season`, 'Scored against own league', 'Percentiles and six dimensions'], claim: 'derived' }
  return { text: `${m} stats per player-season, each measured against its own league and season.`, steps: [`${m} stats per season`, 'Scored against own league', 'Ranked'], claim: 'derived' }
}

/** Which kind of claim a headline number is. */
export function claimOfStat(stat) {
  const t = `${stat.label} ${stat.note ?? ''}`.toLowerCase()
  if (/value|typical|expected|xg|model/.test(t)) return 'modelled'
  if (/score|percentile|pct|similar|gap|benchmark|fit|sd\b|standard/.test(t)) return 'derived'
  return 'measured'
}


function scene(kind, fields) {
  const words = wordCount(fields.narration) || wordCount(`${fields.headline} ${fields.body}`)
  return { id: kind, kind, eyebrow: SCENE_KINDS[kind].eyebrow, headline: '', body: '', narration: '', note: null, claim: 'interpretation', visual: null, visualId: null, hidden: false, removed: false, transition: kind === 'hook' ? 'cut' : kind === 'evidence' ? 'slide' : 'fade', duration: durationFor(kind, words), ...fields }
}

/**
 * Builds a storyboard from a report.
 * meta: { subject: { a, b, team, team2 }, counts: { metrics, teamMetrics } }
 * focus: index of a figure (among the report's figures) to lead the evidence with.
 */
export function buildStoryboard({ report, plan, meta = {}, focus = null, q = null }) {
  if (!report?.blocks) throw new Error('No report to build from')
  const intent = plan?.intent ?? 'data-story'
  const template = templateFor(intent)
  const s = meta.subject ?? {}
  const counts = { metrics: 23, teamMetrics: 18, ...(meta.counts ?? {}) }
  const figures = report.blocks.filter(b => b.kind === 'figure')
  const stats = report.blocks.find(b => b.kind === 'stats')?.items ?? []
  const findings = report.blocks.find(b => b.kind === 'findings')?.items ?? []

  // The visual pool: every report chart with a presentation form, in the template's order.
  const pool = figures.map((f, i) => ({ i, f, v: toVisual(f) })).filter(x => x.v)
  const rank = x => (focus != null && x.i === focus ? -1 : TEMPLATES[template].prefer.indexOf(x.f.chart.type) === -1 ? 99 + x.i : TEMPLATES[template].prefer.indexOf(x.f.chart.type))
  const ordered = pool.slice().sort((a, b) => rank(a) - rank(b))
  const visuals = Object.fromEntries(ordered.map(x => [`fig${x.i}`, { id: `fig${x.i}`, label: x.f.title, visual: x.v }]))
  const focusFig = focus != null ? pool.find(x => x.i === focus) : null

  const hook = hookFor(intent, s, plan ?? { params: {} }, report)
  const title = titleFor(intent, s, hook)
  const method = methodFor(intent, counts)
  const branding = true
  const cta = 'Explore any player or team at triviverse.com/scout-lab'
  const used = new Set()

  const scenes = []
  scenes.push(scene('hook', { headline: hook, body: '', narration: hook, claim: 'interpretation', visual: { type: 'hook', ghost: ordered[0] ? `fig${ordered[0].i}` : null } }))

  const contextBody = brief(report.dek, 22)
  scenes.push(scene('context', {
    headline: focusFig ? focusFig.f.title : s.a && s.b ? `${s.a} and ${s.b}` : s.a || (s.team && s.team2 ? `${s.team} and ${s.team2}` : s.team) || report.eyebrow || 'The question',
    body: contextBody, narration: contextBody, claim: 'measured',
    visual: meta.cards?.length ? { type: 'card', title: report.eyebrow ?? '', facts: meta.cards }
      : report.assumptions?.length ? { type: 'list', items: report.assumptions.slice(0, 2).map(a => brief(a, 26)) } : null,
  }))

  scenes.push(scene('method', { headline: 'From match data to a number', body: brief(method.text, 26), narration: brief(method.text, 26), claim: method.claim, visual: { type: 'steps', steps: method.steps } }))

  const big = stats.filter(x => x.value != null && String(x.value).length <= 12).slice(0, 2)
  const discoveryLine = endStop(report.headline)
  scenes.push(scene('discovery', {
    headline: report.headline, body: big.length ? '' : brief(findings[0], 22),
    narration: `${discoveryLine} ${findings[0] && !findings[0].startsWith('Top three') ? endStop(brief(findings[0], 18)) : ''}`.trim(),
    claim: big[0] ? claimOfStat(big[0]) : 'derived', note: report.confidence?.level === 'low' ? brief(report.confidence.text, 22) : null,
    visual: big.length ? { type: 'bigstat', items: big.map(x => ({ label: x.label, value: String(x.value), note: x.note ?? null })) } : null,
    visualId: big.length ? null : ordered[0] ? `fig${ordered[0].i}` : null,
  }))
  if (findings[0]) used.add(findings[0])

  for (const x of ordered.slice(0, 2)) {
    const e = x.f.explain || {}
    const say = brief(e.reading || x.f.subtitle || e.measure, 22)
    scenes.push(scene('evidence', {
      eyebrow: x.f.eyebrow ? String(x.f.eyebrow) : SCENE_KINDS.evidence.eyebrow,
      headline: x.f.title, body: brief(x.f.subtitle, 24), narration: say || brief(x.f.subtitle, 24),
      claim: x.v.claim, note: e.limits ? brief(e.limits, 18) : null, visualId: `fig${x.i}`,
    }))
  }

  const more = findings.filter(f => !used.has(f)).slice(0, 3)
  if (more.length || report.confidence) {
    scenes.push(scene('interpretation', {
      headline: template === 'recruitment' ? 'Why these names' : template === 'player-comparison' ? 'What the numbers say' : 'What it means',
      body: more.length ? '' : brief(report.confidence?.text, 30),
      narration: more.length ? brief(more.join(' '), 26) : brief(report.confidence?.text, 24),
      claim: 'derived', note: report.confidence ? brief(report.confidence.text, 20) : null,
      visual: more.length ? { type: 'list', items: more.map(f => brief(f, 26)) } : null,
    }))
  }

  const limit = brief(report.limits?.[0], 20)
  const closing = closingFor(intent, s)
  scenes.push(scene('conclusion', {
    headline: closing, body: limit, narration: `${closing} ${branding ? cta : ''}`.trim(), claim: 'interpretation',
    visual: { type: 'outro', cta },
  }))

  // Ids are stable per position (hook-1, evidence-5, …): the same analysis gives the same storyboard.
  scenes.forEach((x, i) => { x.id = `${x.kind}-${i + 1}` })
  return {
    version: 1, template, intent, q, title, hook, description: brief(report.dek, 45),
    cta, branding, captions: true, narration: false,
    subject: s, source: report.source ?? '', confidence: report.confidence?.level ?? null,
    assumptions: report.assumptions ?? [], scenes, visuals,
  }
}

/** The narrative outline, as shown in the concept panel. */
export const storyline = sb => sb.scenes.filter(x => !x.removed && !x.hidden).map(x => SCENE_KINDS[x.kind].label)

/** The visual a scene shows: its own, or one from the report's pool. */
export const visualOf = (sb, sc) => (sc.visualId ? sb.visuals[sc.visualId]?.visual ?? null : sc.visual)

/** A post caption for the platform, with the data source. */
export function postCaption(sb) {
  return [sb.title, '', sb.description, '', sb.branding ? 'Made with Triviverse Scout Lab · triviverse.com/scout-lab' : null, sb.source].filter(x => x != null).join('\n').trim()
}

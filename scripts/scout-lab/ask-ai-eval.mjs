#!/usr/bin/env node
// `npm run ask-ai-eval [-- --only 5] [-- "your question"]`: runs test questions through the AI
// reading (Claude Haiku via the Claude Code CLI, on the signed-in subscription) and then
// through the real engine, and reports which produce a report, which are refused, and how
// each was read. Every run uses subscription usage: about one short Haiku call per question.
// Results: .scoutlab-ai/eval-<date>.json (git-ignored).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { readQuestion } from './ask-ai-dev.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const QUESTIONS = [
  // Questions the rule-based reader can't place today
  'Which Serie A midfielders under 23 make lots of key passes but are rarely dispossessed?',
  'Best dribbling full-backs in the Bundesliga last season',
  'Which centre-backs win the most aerial duels and also complete lots of long balls?',
  'Who are the most creative defenders in Europe?',
  'Strikers with at least 15 goals who rarely shoot from distance',
  'Which Arsenal players had the most touches in 2023/24?',
  'What was the best single season for key passes in our data?',
  'Young wingers who take on defenders and create big chances',
  'Which midfielders tackle a lot and still pass accurately?',
  'Who had the most goal contributions in La Liga 2022/23?',
  'Find me a cheap alternative to Declan Rice',
  'Is Bukayo Saka better than Phil Foden?',
  'How good is Florian Wirtz really?',
  'players over 30 still putting up elite numbers for chances created',
  'Which teams play most like Pep\'s City?',
  // Questions the rules already handle (does the AI agree?)
  'Who played most like Salah at 23?',
  'Who should Manchester United sign to improve their midfield?',
  'Which teams have the most unusual playing styles?',
  // The data can't answer these: should be refused honestly
  'Who will win the Premier League this season?',
  'Which players have the most injuries?',
  'Who scored the most in the Champions League?',
  'How fast is Kylian Mbappé?',
]

const args = process.argv.slice(2)
const only = args.includes('--only') ? Number(args[args.indexOf('--only') + 1]) : null
const custom = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--only')
const list = custom.length ? custom : only ? QUESTIONS.slice(0, only) : QUESTIONS

const server = await createServer({ root: ROOT, configFile: false, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
const load = m => server.ssrLoadModule(m)
const [lab, teamsM, recruitM, parseM, intentsM, ai] = await Promise.all(['/src/scoutlab/lab.js', '/src/scoutlab/teams.js', '/src/scoutlab/recruit.js', '/src/scoutlab/ask/parse.js', '/src/scoutlab/ask/intents.js', '/src/scoutlab/ask/ai.js'].map(load))
const read = f => JSON.parse(readFileSync(path.join(ROOT, 'src/scoutlab/data', f), 'utf8'))
const raw = read('index.json')
const index = lab.buildIndex(raw)
const teams = teamsM.buildTeams(read('teams/index.json'))
const recruit = recruitM.buildRecruit(index, read('recruit/index.json'))
const cat = parseM.buildCatalog({ people: index.people, clubs: read('teams/clubs.json'), seasons: index.seasons })
const ctx = { load: async () => ({ index, teams, recruit }), loaders: { player: lab.loadPlayer, club: teamsM.loadClub, squad: recruitM.loadSquad, shots: teamsM.loadTeamShots } }
const system = ai.aiPrompt(raw.meta), schema = ai.aiSchema(raw.meta)

console.log(`Reading ${list.length} questions with Claude Haiku (subscription), then running each plan…\n`)
const results = []
let next = 0
async function worker() {
  while (next < list.length) {
    const q = list[next++]
    const rule = intentsM.interpret(q, cat)
    const row = { question: q, rules: rule.unanswerable ? 'can’t place' : rule.plan.intent }
    try {
      const r = await readQuestion({ question: q, system, schema })
      row.ms = r.ms; row.reading = r.ai.reading; row.ai = r.ai
      const planned = ai.planFromAi(r.ai, q, cat, index)
      if (planned.unanswerable) { row.outcome = 'refused'; row.detail = planned.unanswerable.reason }
      else {
        row.intent = planned.plan.intent
        const out = await intentsM.execute(planned.plan, ctx)
        if (out.report) { row.outcome = 'report'; row.detail = out.report.headline }
        else { row.outcome = 'no data'; row.detail = out.unanswerable?.reason }
      }
    } catch (e) { row.outcome = 'error'; row.detail = String(e.message) }
    results.push(row)
    const mark = { report: '✓', refused: '·', 'no data': '○', error: '✗' }[row.outcome]
    console.log(`${mark} ${q}\n   AI: ${row.reading ?? '-'}${row.intent ? ` [${row.intent}]` : ''}${row.ms ? ` (${(row.ms / 1000).toFixed(1)} s)` : ''}\n   → ${row.detail}\n   rules alone: ${row.rules}\n`)
  }
}
await Promise.all([worker(), worker(), worker()])
await server.close()

const count = k => results.filter(r => r.outcome === k).length
console.log(`Reports ${count('report')} · refused ${count('refused')} · no data ${count('no data')} · errors ${count('error')}  (of ${results.length})`)
console.log('Check each line by eye: a report can still be the wrong reading, and a refusal can be right.')
mkdirSync(path.join(ROOT, '.scoutlab-ai'), { recursive: true })
const file = path.join(ROOT, '.scoutlab-ai', `eval-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`)
writeFileSync(file, JSON.stringify(results, null, 2))
console.log(`Saved ${path.relative(ROOT, file)}`)

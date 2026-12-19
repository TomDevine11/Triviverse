// Ask Scout Lab's AI reading, test phase: a Vite dev-server plugin, so it exists only on your
// own machine while `npm run dev:ask-ai` runs. Never part of a build or the deployed site.
//
// It reads a question with Claude Haiku through the Claude Code CLI (`claude -p`), which runs
// on the signed-in personal subscription: no API key, no separate bill, and it simply stops
// when the subscription's usage limit is reached. A daily cap here adds a second brake.
//
//   GET  /__scoutlab-ai/status  → { enabled, today, cap }
//   POST /__scoutlab-ai/plan    { question } → { ai, ms }   (the model's structured reading)
//
// Safety: off unless SCOUTLAB_AI=1; same-origin JSON requests only, so another website open in
// the browser can't spend the subscription; questions only (the prompt is built here from the
// data files, never sent by the page); every call logged to .scoutlab-ai/log.jsonl (git-ignored).

import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CAP = Number(process.env.SCOUTLAB_AI_CAP || 150)
const MODEL = process.env.SCOUTLAB_AI_MODEL || 'haiku'
const TIMEOUT = 45_000

/** Runs one reading through the CLI. Shared with the evaluation script. */
export function readQuestion({ question, system, schema, model = MODEL }) {
  const empty = path.join(tmpdir(), 'scoutlab-ai-empty')
  mkdirSync(empty, { recursive: true })
  // "Question:" first, so a question can never be read as a command-line flag.
  const args = ['-p', `Question: ${question}`, '--model', model, '--output-format', 'json', '--json-schema', JSON.stringify(schema), '--system-prompt', system,
    '--tools', '', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '']
  return new Promise((resolve, reject) => {
    const t0 = Date.now()
    // cwd is an empty folder so no project instructions (CLAUDE.md) reach the model.
    const child = spawn('claude', args, { cwd: empty, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('The AI reading timed out.')) }, TIMEOUT)
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('error', e => { clearTimeout(timer); reject(new Error(`Could not start the claude CLI: ${e.message}`)) })
    child.on('close', code => {
      clearTimeout(timer)
      let j = null
      try { j = JSON.parse(out) } catch { /* fall through */ }
      if (!j) return reject(new Error(`The claude CLI exited ${code}: ${(err || out).slice(0, 300)}`))
      if (j.is_error || !j.structured_output) return reject(new Error(`The AI reading failed: ${String(j.result || j.subtype || 'no structured output').slice(0, 300)}`))
      resolve({ ai: j.structured_output, ms: Date.now() - t0, usage: { input: j.usage?.input_tokens, cached: j.usage?.cache_read_input_tokens, output: j.usage?.output_tokens, notionalUsd: j.total_cost_usd } })
    })
  })
}

export default function scoutLabAiDev() {
  return {
    name: 'scoutlab-ai-dev',
    apply: 'serve',
    configureServer(server) {
      const enabled = process.env.SCOUTLAB_AI === '1'
      const root = server.config.root
      const logDir = path.join(root, '.scoutlab-ai'), logFile = path.join(logDir, 'log.jsonl')
      const today = () => {
        if (!existsSync(logFile)) return 0
        const d = new Date().toISOString().slice(0, 10)
        return readFileSync(logFile, 'utf8').split('\n').filter(l => l.startsWith(`{"t":"${d}`)).length
      }
      let prompt = null
      const getPrompt = async () => {
        if (prompt) return prompt
        const meta = JSON.parse(readFileSync(path.join(root, 'src/scoutlab/data/index.json'), 'utf8')).meta
        const { aiPrompt, aiSchema } = await server.ssrLoadModule('/src/scoutlab/ask/ai.js')
        prompt = { system: aiPrompt(meta), schema: aiSchema(meta) }
        return prompt
      }
      server.watcher.on('change', f => { if (/src[\\/]scoutlab[\\/]ask[\\/](ai|query|lexicon)\.js$/.test(f)) prompt = null })

      server.middlewares.use('/__scoutlab-ai', async (req, res) => {
        const send = (status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)) }
        if (req.method === 'GET' && req.url.startsWith('/status')) return send(200, { enabled, today: enabled ? today() : 0, cap: CAP, model: MODEL })
        if (!enabled) return send(404, { error: 'AI reading is off. Start it with npm run dev:ask-ai.' })
        if (req.method !== 'POST' || !req.url.startsWith('/plan')) return send(404, { error: 'Not found' })
        // Same origin only: a page from another site can't send a JSON POST here without a
        // CORS preflight, which this endpoint never answers.
        const origin = req.headers.origin, host = req.headers.host
        if (!origin || new URL(origin).host !== host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return send(403, { error: 'Local page only.' })
        if (!String(req.headers['content-type']).startsWith('application/json')) return send(415, { error: 'JSON only.' })
        let body = ''
        for await (const chunk of req) { body += chunk; if (body.length > 4000) return send(413, { error: 'Too long.' }) }
        let question
        try { question = String(JSON.parse(body).question || '').trim() } catch { return send(400, { error: 'Bad JSON.' }) }
        if (!question || question.length > 300) return send(400, { error: 'Ask a question of up to 300 characters.' })
        const used = today()
        if (used >= CAP) return send(429, { error: `Today’s test cap of ${CAP} AI readings is used up. Raise SCOUTLAB_AI_CAP to allow more.` })
        mkdirSync(logDir, { recursive: true })
        try {
          const { system, schema } = await getPrompt()
          const out = await readQuestion({ question, system, schema })
          appendFileSync(logFile, `${JSON.stringify({ t: new Date().toISOString(), question, ms: out.ms, ok: true, ai: out.ai, usage: out.usage })}\n`)
          send(200, { ...out, today: used + 1, cap: CAP })
        } catch (e) {
          appendFileSync(logFile, `${JSON.stringify({ t: new Date().toISOString(), question, ok: false, error: String(e.message) })}\n`)
          send(502, { error: String(e.message) })
        }
      })
    },
  }
}

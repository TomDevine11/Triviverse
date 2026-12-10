#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────
// ARTICLE CHARTS: one original chart or map per article, drawn from the same
// data the games use. Run by hand and commit the output (sharp is a dev
// dependency and the production build never runs this):
//
//   npm run article-charts              # all
//   npm run article-charts -- slug ...  # only these
//
// For each article it writes
//   public/article-img/<slug>.webp      desktop, 1520px wide (760 CSS px)
//   public/article-img/<slug>-m.webp    phone, 720px wide (360 CSS px)
//   public/article-img/<slug>-t.webp    thumbnail: the phone chart without its heading
//   public/og/articles/<slug>.png       1200×630 share image
// and src/articles/content/figures.generated.json (sizes, read by build.mjs).
// Alt text and captions are written by hand in src/articles/content/figures.js.
//
// Like the articles, these are dated snapshots. If you refresh the football data
// and re-run this, the chart moves on but the article text does not: update both.
// The phone version is drawn separately, not scaled down, so its text stays legible.
// ─────────────────────────────────────────────────────────────────────────
import sharp from 'sharp'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ARTICLES, CATEGORIES } from '../../src/articles/content/index.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = path.join(ROOT, 'public/article-img'), OG = path.join(ROOT, 'public/og/articles')
const SIZES = path.join(ROOT, 'src/articles/content/figures.generated.json')
mkdirSync(OUT, { recursive: true }); mkdirSync(OG, { recursive: true })
const json = f => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'))
const fb = f => json(`src/data/football501/${f}.generated.json`)
const geo = f => json(`src/geography/data/${f}.generated.json`)

// ── Design tokens. Violet/amber pass the dataviz palette checks on this surface. ──
const C = { bg: '#12101d', ink: '#f2f0fa', sub: '#c9c6d6', mute: '#9b98ad', grid: '#2a2640', violet: '#8b5cf6', amber: '#d97706', dim: '#4b4566', land: '#2d2945', sea: '#12101d' }
const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif'
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const T = (x, y, s, { size = 14, fill = C.sub, anchor = 'start', weight = 400, halo } = {}) =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${halo ? ` stroke="${C.bg}" stroke-width="4" stroke-linejoin="round" paint-order="stroke"` : ''} text-anchor="${anchor}">${esc(s)}</text>`
const line = (x1, y1, x2, y2, stroke = C.grid, w = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"/>`
const fmt = n => Math.round(n).toLocaleString('en-GB')
const width = (s, size) => [...String(s)].length * size * 0.54
const season = y => `${y}/${String((+y + 1) % 100).padStart(2, '0')}`

// Bar with a square baseline and a 4px rounded data end.
const hbar = (x, y, w, h, fill) => w < 5 ? `<rect x="${x}" y="${y}" width="${Math.max(w, 1.5)}" height="${h}" fill="${fill}"/>`
  : `<path d="M${x} ${y}h${w - 4}a4 4 0 0 1 4 4v${h - 8}a4 4 0 0 1 -4 4h${4 - w}z" fill="${fill}"/>`
const vbar = (x, y, w, h, fill) => { const r = Math.min(4, w / 2, h); return `<path d="M${x} ${y + h}v${r - h}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - r}z" fill="${fill}"/>` }

// A frame: title, subtitle, optional legend; `draw(y0)` returns { svg, bottom }.
function frame(W, { title, sub, legend }, draw) {
  const phone = W < 500, pad = phone ? 16 : 24
  let y = phone ? 30 : 38, s = ''
  const wrap = (text, size) => { const out = ['']; for (const w of text.split(' ')) { const t = `${out.at(-1)} ${w}`.trim(); if (width(t, size) > W - 2 * pad && out.at(-1)) out.push(w); else out[out.length - 1] = t } return out }
  const ts = phone ? 17 : 21
  for (const l of wrap(title, ts)) { s += T(pad, y, l, { size: ts, fill: C.ink, weight: 700 }); y += ts + 5 }
  for (const l of wrap(sub, 13.5)) { s += T(pad, y, l, { size: 13.5, fill: C.mute }); y += 18 }
  if (legend) {
    y += 8; let x = pad
    for (const [label, color] of legend) { s += `<circle cx="${x + 5}" cy="${y - 4.5}" r="5" fill="${color}"/>` + T(x + 16, y, label, { size: 13.5 }); x += 34 + width(label, 13.5) }
    y += 16
  }
  const r = draw(y + 6, pad, phone)
  const H = Math.ceil(r.bottom + (phone ? 34 : 38))
  s += r.svg + T(W - pad, H - 14, 'triviverse.com', { size: 12, fill: C.mute, anchor: 'end' })
  return { W, H, y0: y, svg: `<rect width="${W}" height="${H}" rx="14" fill="${C.bg}"/>${s}` }
}

// ── Chart forms ──
function bars(W, head, rows, { color = C.violet, hi, format = fmt, labelW, note } = {}) {
  return frame(W, head, (y0, pad, phone) => {
    const size = phone ? 13 : 14.5, step = phone ? 25 : 28, h = phone ? 13 : 15
    const lw = labelW?.[phone ? 1 : 0] ?? Math.min(phone ? 150 : 250, Math.max(...rows.map(r => width(r[0], size))) + 12)
    const vw = Math.max(...rows.map(r => width(format(r[1]), size))) + 12, max = Math.max(...rows.map(r => r[1]))
    let s = line(pad + lw, y0, pad + lw, y0 + rows.length * step, C.dim)
    rows.forEach(([label, v], i) => {
      const y = y0 + i * step, w = (W - 2 * pad - lw - vw) * v / max
      s += T(pad + lw - 10, y + step / 2 + 5, label, { size, anchor: 'end' }) + hbar(pad + lw, y + (step - h) / 2, w, h, !hi || hi(label, i) ? color : C.dim)
        + T(pad + lw + w + 8, y + step / 2 + 5, format(v), { size, fill: C.ink, weight: 600 })
    })
    let bottom = y0 + rows.length * step
    if (note) { bottom += 20; s += T(pad, bottom, note, { size: 12.5, fill: C.mute }) }
    return { svg: s, bottom }
  })
}

// Two values per row joined by a line. rows: [label, a, b]
function dumbbell(W, head, rows, { colors = [C.violet, C.amber], ticks, max = Math.max(...ticks), format = fmt } = {}) {
  return frame(W, head, (y0, pad, phone) => {
    const size = phone ? 12.5 : 14, step = phone ? 24 : 27
    const lw = Math.max(...rows.map(r => width(r[0], size))) + 12, x0 = pad + lw + 8, x1 = W - pad - 14
    const X = v => x0 + (x1 - x0) * v / max, bottom = y0 + rows.length * step
    let s = ''
    for (const t of ticks) s += line(X(t), y0, X(t), bottom) + T(X(t), bottom + 18, format(t), { size: 12, fill: C.mute, anchor: 'middle' })
    rows.forEach(([label, a, b], i) => {
      const y = y0 + (i + 0.5) * step
      s += T(pad + lw - 6, y + 5, label, { size, anchor: 'end' }) + line(X(a), y, X(b), y, C.dim, 3)
      const off = Math.abs(X(a) - X(b)) < 12 ? 4.5 : 0 // nearly equal: stagger so neither dot hides the other
      for (const [v, c, d] of [[b, colors[1], off], [a, colors[0], -off]]) s += `<circle cx="${X(v)}" cy="${y + d}" r="6.5" fill="${c}" stroke="${C.bg}" stroke-width="2"/>`
    })
    return { svg: s, bottom: bottom + 22 }
  })
}

function columns(W, head, rows, { ticks, format = fmt, hi, labels, every = [4, 8] }) {
  return frame(W, head, (y0, pad, phone) => {
    const H = phone ? 210 : 270, x0 = pad + 34, x1 = W - pad, top = y0 + 22, base = top + H, max = Math.max(...ticks)
    const step = (x1 - x0) / rows.length, w = Math.min(24, step - (phone ? 2 : 4)), Y = v => base - H * v / max
    let s = ''
    for (const t of ticks) s += line(x0, Y(t), x1, Y(t), t ? C.grid : C.dim) + T(x0 - 8, Y(t) + 4, format(t), { size: 12, fill: C.mute, anchor: 'end' })
    rows.forEach(([label, v], i) => {
      const x = x0 + i * step + (step - w) / 2
      s += vbar(x, Y(v), w, base - Y(v), !hi || hi(label) ? C.violet : C.dim)
      if (i % every[phone ? 1 : 0] === 0) { const last = i === rows.length - 1; s += T(i ? (last ? x + w : x + w / 2) : x, base + 18, label, { size: 12, fill: C.mute, anchor: i ? (last ? 'end' : 'middle') : 'start' }) }
      const l = labels?.[label]; if (l && (!phone || l.phone)) {
        const tx = x + w / 2, a = l.anchor || 'middle'
        s += T(tx + (a === 'end' ? w / 2 : a === 'start' ? -w / 2 : 0), Y(v) - 8, phone ? l.phone : l.text, { size: phone ? 12 : 13, fill: C.ink, weight: 600, anchor: a })
      }
    })
    return { svg: s, bottom: base + 24 }
  })
}

// series: [{ name, pts: [[x, y]], color, labelDy }]
function lines(W, head, series, { xTicks, yTicks, xFmt = String, yFmt = fmt, right = [150, 96], h = [320, 260], short = {} }) {
  return frame(W, head, (y0, pad, phone) => {
    const H = h[phone ? 1 : 0], x0 = pad + 34, x1 = W - pad - right[phone ? 1 : 0], top = y0 + 8, base = top + H
    const xs = series.flatMap(s => s.pts.map(p => p[0])), xm = Math.min(...xs), xM = Math.max(...xs), max = Math.max(...yTicks)
    const X = v => x0 + (x1 - x0) * (v - xm) / (xM - xm), Y = v => base - H * v / max
    let s = ''
    for (const t of yTicks) s += line(x0, Y(t), x1, Y(t), t ? C.grid : C.dim) + T(x0 - 8, Y(t) + 4, yFmt(t), { size: 12, fill: C.mute, anchor: 'end' })
    for (const t of xTicks[phone ? 1 : 0]) s += T(X(t), base + 18, xFmt(t), { size: 12, fill: C.mute, anchor: 'middle' })
    for (const l of series) {
      const [ex, ey] = l.pts.at(-1)
      s += `<path d="M${l.pts.map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('L')}" fill="none" stroke="${l.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`
        + `<circle cx="${X(ex)}" cy="${Y(ey)}" r="5.5" fill="${l.color}" stroke="${C.bg}" stroke-width="2"/>`
        + T(X(ex) + (l.dx ?? 10), Y(ey) + 5 + (l.dy || 0), phone ? (short[l.name] || l.name) : l.name, { size: phone ? 12 : 13.5, fill: C.ink, weight: 600, anchor: l.anchor, halo: true })
    }
    return { svg: s, bottom: base + 24 }
  })
}

// pts: [{ x, y, label?, hi?, dx, dy, anchor }]
function scatter(W, head, pts, { x, y, guide, h = [400, 340] }) {
  return frame(W, head, (y0, pad, phone) => {
    const H = h[phone ? 1 : 0], x0 = pad + 42, x1 = W - pad - 8, top = y0 + 20, base = top + H
    const sc = (o, a, b) => v => { const f = o.log ? Math.log10 : n => n; return a + (b - a) * (f(v) - f(o.min)) / (f(o.max) - f(o.min)) }
    const X = sc(x, x0, x1), Y = sc(y, base, top)
    let s = T(pad, y0 + 6, y.label, { size: 12.5, fill: C.mute })
    for (const t of y.ticks) s += line(x0, Y(t), x1, Y(t)) + T(x0 - 8, Y(t) + 4, (y.fmt || fmt)(t), { size: 12, fill: C.mute, anchor: 'end' })
    for (const t of x.ticks) s += T(X(t), base + 18, (x.fmt || fmt)(t), { size: 12, fill: C.mute, anchor: 'middle' })
    s += line(x0, base, x1, base, C.dim) + T(x1, base + 36, x.label, { size: 12.5, fill: C.mute, anchor: 'end' })
    if (guide) s += line(X(guide.from[0]), Y(guide.from[1]), X(guide.to[0]), Y(guide.to[1]), C.mute, 1) + T(X(guide.at[0]), Y(guide.at[1]), guide.label, { size: 12.5, fill: C.mute, anchor: guide.anchor || 'start' })
    for (const p of [...pts].sort((a, b) => !!a.hi - !!b.hi)) s += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${p.hi ? 6 : 4.5}" fill="${p.hi ? C.amber : C.violet}" fill-opacity="${p.hi ? 1 : 0.75}" stroke="${C.bg}" stroke-width="1.5"/>`
    for (const p of pts) if (p.label && !(phone && p.desk)) s += T(X(p.x) + (p.dx ?? 10), Y(p.y) + (p.dy ?? 5), p.label, { size: phone ? 12 : 13, fill: p.hi ? C.ink : C.sub, weight: p.hi ? 700 : 400, anchor: p.anchor || 'start', halo: true })
    return { svg: s, bottom: base + 40 }
  })
}

// World map (Mercator, from the games' Natural Earth shapes).
// fill(code) → colour; over(X) → extra svg in map units; box = [x, y, w, h] or [desktop, phone].
const WORLD = geo('world'), SHAPE = new Map(WORLD.countries.map(c => [c.code, c]))
const CTRY = new Map(geo('countries').countries.map(c => [c.code, c]))
const centre = code => { const b = SHAPE.get(code).bb; return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] }
function map(W, head, { fill, over, box = [0, 60, 4000, 2520], key }) {
  return frame(W, head, (y0, pad, phone) => {
    const [bx, by, bw, bh] = Array.isArray(box[0]) ? box[phone ? 1 : 0] : box
    const w = W - 2 * pad, k = w / bw, h = bh * k
    const shapes = WORLD.countries.filter(c => c.code !== 'AQ').map(c => `<path d="${c.d}" fill="${fill(c.code) || C.land}" stroke="${C.bg}" stroke-width="${0.6 / k}" fill-rule="evenodd"/>`).join('')
    let s = `<svg x="${pad}" y="${y0}" width="${w}" height="${h}" viewBox="${bx} ${by} ${bw} ${bh}"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="#0d0b16"/>${shapes}${over ? over(1 / k, phone) : ''}</svg>`, bottom = y0 + h
    if (key) { // ordinal key
      let x = pad; bottom += 26
      for (const [label, color] of key) { s += `<rect x="${x}" y="${bottom - 11}" width="14" height="14" rx="3" fill="${color}"/>` + T(x + 20, bottom + 1, label, { size: 12.5 }); x += 34 + width(label, 12.5) }
    }
    return { svg: s, bottom }
  })
}
const mapText = (x, y, s, u, o = {}) => `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${(o.size || 13) * u}" font-weight="700" fill="${C.ink}" stroke="#0d0b16" stroke-width="${3 * u}" paint-order="stroke" text-anchor="${o.anchor || 'middle'}">${esc(s)}</text>`

// ── Data helpers ──
const HIST = {}, PERF = {}
const hist = c => (HIST[c] ??= fb(`history.${c}`)), perf = c => (PERF[c] ??= fb(`performance.${c}`).performance)
const idOf = (c, name) => { const l = hist(c).players.filter(p => p.name === name); if (l.length !== 1) throw new Error(`${name}: ${l.length} matches in ${c}`); return l[0].id }
const bySeason = (c, name, col) => { const id = idOf(c, name), o = {}; for (const r of perf(c)) if (r[0] === id) o[+r[2]] = (o[+r[2]] || 0) + r[col]; return Object.entries(o).map(([s, v]) => [+s, v]).sort((a, b) => a[0] - b[0]) }
const cumulative = rows => { let t = 0; return rows.map(([s, v]) => [s, t += v]) }
const table = (slug, n = 0) => ARTICLES.find(a => a.slug === slug).body.filter(b => b.table)[n].table.rows
const SHORT = { 'Tottenham Hotspur': 'Tottenham', 'Manchester City': 'Man City', 'Manchester United': 'Man Utd', 'Newcastle United': 'Newcastle', 'Crystal Palace': 'C. Palace', 'Coventry City': 'Coventry', 'Leeds United': 'Leeds', 'Brighton & Hove Albion': 'Brighton', 'Nottingham Forest': 'Nottm Forest', 'Ipswich Town': 'Ipswich', 'Hull City': 'Hull' }
const eur = s => +String(s).replace(/[^\d.]/g, '')
const neighbours = code => CTRY.get(code)?.n || []

// ── One entry per article ──
const CHARTS = {
  'champions-league-all-time-top-scorers': W => {
    const named = { 'Cristiano Ronaldo': { dx: -10, anchor: 'end' }, 'Lionel Messi': { dx: -10, anchor: 'end' }, 'Robert Lewandowski': { dx: 10 }, 'Karim Benzema': { dx: 10 }, 'Erling Haaland': { hi: true, dx: -11, anchor: 'end' }, 'Thomas Müller': { dx: -8, dy: -10, anchor: 'end' }, 'Raúl': { dx: 10 }, 'Kylian Mbappé': { dx: 10 }, 'Zlatan Ibrahimović': { dx: 9, dy: 7, desk: true } }
    const pts = hist('CL').players.filter(p => p.comps.CL.goals >= 30).map(p => ({ x: p.comps.CL.apps, y: p.comps.CL.goals, label: named[p.name] && (W < 500 ? p.name.split(' ').at(-1) : p.name), ...named[p.name] }))
    return scatter(W, { title: 'Haaland is the only one above a goal a game', sub: 'Champions League goals and games, every player with 30 or more goals' }, pts,
      { x: { min: 0, max: 190, ticks: [0, 50, 100, 150], label: 'Games played' }, y: { min: 0, max: 150, ticks: [0, 50, 100, 150], label: 'Goals' }, guide: { from: [0, 0], to: [150, 150], at: W < 500 ? [104, 122] : [112, 122], label: 'One goal a game', anchor: 'end' } })
  },
  'premier-league-record-goalscorer-for-every-club': W => dumbbell(W, { title: 'How safe is each club’s scoring record?', sub: 'Premier League goals for the club, 2026/27 teams', legend: [['Record scorer', C.violet], ['Next best', C.amber]] },
    table('premier-league-record-goalscorer-for-every-club').map(r => [SHORT[r[0]] || r[0], r[2], +r[4].match(/\d+$/)[0]]), { ticks: [0, 50, 100, 150, 200], max: 220 }),
  'players-who-won-the-league-in-the-most-countries': W => bars(W, { title: 'Almost nobody wins the league in five countries', sub: 'Players by number of countries where they won a top-division title, of 5,642 in our records' },
    [['Three countries', 142], ['Four countries', 28], ['Five countries', 3]], { hi: l => l.startsWith('Five') }),
  'most-capped-players-and-top-scorers-by-country': W => dumbbell(W, { title: 'The caps record and the goals record', sub: 'Most caps and most goals for each national team', legend: [['Most caps', C.violet], ['Most goals', C.amber]] },
    table('most-capped-players-and-top-scorers-by-country').map(r => [r[0], r[2], r[4]]), { ticks: [0, 50, 100, 150, 200, 250] }),
  'premier-league-club-record-signings': W => { const [buy, sell] = [0, 1].map(n => table('premier-league-club-record-signings', n)); return dumbbell(W, { title: 'What each club has paid, and been paid', sub: 'Record signing and record sale, € million, 2026/27 clubs', legend: [['Record signing', C.violet], ['Record sale', C.amber]] },
    buy.map(r => [SHORT[r[0]] || r[0], eur(r[4]), eur(sell.find(q => q[0] === r[0])[4])]), { ticks: [0, 50, 100, 150] }) },
  'premier-league-journeymen': W => { const n = {}; for (const p of hist('GB1').players) { const k = Object.values(p.comps.GB1.clubs).filter(c => c.apps > 0).length; n[k] = (n[k] || 0) + 1 } return bars(W, { title: 'Two players in three never get a second club', sub: 'Premier League players since 1992, by number of clubs they played for in the league' }, Object.entries(n).map(([k, v]) => [`${k} club${k === '1' ? '' : 's'}`, v]), { hi: (l, i) => i >= 6, note: 'Seven clubs or more: just six players.' }) },
  'premier-league-one-club-men': W => frame(W, { title: 'One club, one long line', sub: 'First to last Premier League season, with total appearances. Top 15 one-club players' }, (y0, pad, phone) => {
    const rows = table('premier-league-one-club-men').slice(0, 15).map(r => { const s = bySeason('GB1', r[0], 3).filter(x => x[1] > 0); return [r[0], s[0][0], s.at(-1)[0] + 1, r[2]] })
    const size = phone ? 12.5 : 14, step = phone ? 24 : 27, lw = Math.max(...rows.map(r => width(r[0], size))) + 12, x0 = pad + lw, x1 = W - pad - 40, X = v => x0 + (x1 - x0) * (v - 1992) / 35, bottom = y0 + rows.length * step
    let s = ''
    for (const t of phone ? [1992, 2007, 2022] : [1992, 1997, 2002, 2007, 2012, 2017, 2022]) s += line(X(t), y0, X(t), bottom) + T(X(t), bottom + 18, t, { size: 12, fill: C.mute, anchor: 'middle' })
    rows.forEach(([n, a, b, apps], i) => { const y = y0 + (i + 0.5) * step; s += T(pad + lw - 10, y + 5, n, { size, anchor: 'end' }) + `<rect x="${X(a)}" y="${y - 6}" width="${X(b) - X(a)}" height="12" rx="4" fill="${i ? C.violet : C.amber}"/>` + T(X(b) + 7, y + 5, apps, { size, fill: C.ink, weight: 600 }) })
    return { svg: s, bottom: bottom + 22 }
  }),
  'most-premier-league-goals-in-a-season': W => {
    const t = {}; for (const [i, , s, , g] of perf('GB1')) { (t[s] ??= {})[i] = (t[s][i] || 0) + g }
    const rows = Object.entries(t).filter(([s]) => +s < 2026).map(([s, o]) => [season(s), Math.max(...Object.values(o))])
    return columns(W, { title: 'How many goals it takes to be top scorer', sub: 'Highest Premier League total each season, 1992/93 to 2025/26' }, rows,
      { ticks: [0, 10, 20, 30, 40], hi: l => l === '2022/23', every: [4, 11], labels: { '1994/95': { text: 'Shearer 34', phone: 'Shearer 34', anchor: 'start' }, '2017/18': { text: 'Salah 32', phone: 'Salah 32', anchor: 'end' }, '2022/23': { text: 'Haaland 36', phone: '36' } } })
  },
  'players-who-played-for-both-rivals': W => { const h = hist('GB1'), id = n => Object.keys(h.clubs).find(i => h.clubs[i].name === n)
    const P = [['Arsenal and Chelsea', 'Arsenal FC', 'Chelsea FC'], ['Newcastle and Sunderland', 'Newcastle United', 'Sunderland AFC'], ['Chelsea and Tottenham', 'Chelsea FC', 'Tottenham Hotspur'], ['Villa and Birmingham', 'Aston Villa', 'Birmingham City'], ['Liverpool and Everton', 'Liverpool FC', 'Everton FC'], ['Man Utd and Man City', 'Manchester United', 'Manchester City'], ['Arsenal and Tottenham', 'Arsenal FC', 'Tottenham Hotspur'], ['Liverpool and Man Utd', 'Liverpool FC', 'Manchester United']]
    return bars(W, { title: 'The divide hardly anyone crosses', sub: 'Players with Premier League appearances for both clubs, since 1992' }, P.map(([l, a, b]) => [l, h.players.filter(p => p.comps.GB1.clubs[id(a)]?.apps && p.comps.GB1.clubs[id(b)]?.apps).length]), { hi: l => l === 'Liverpool and Man Utd', labelW: [200, 172] }) },
  'top-premier-league-scorer-from-every-country': W => { const nat = new Map(hist('GB1').players.map(p => [p.id, p.nat])), o = {}; for (const [i, , s, , g] of perf('GB1')) { const a = (o[s] ??= [0, 0]); a[1] += g; if (nat.get(i) === 'England') a[0] += g }
    return lines(W, { title: 'England’s shrinking share of the goals', sub: 'Share of Premier League goals scored by English players, 1992/93 to 2025/26' }, [{ name: W < 500 ? '26%' : '26% in 2025/26', color: C.violet, pts: Object.entries(o).filter(([s]) => +s < 2026).map(([s, [a, b]]) => [+s, 100 * a / b]) }], { xTicks: [[1992, 2000, 2008, 2016, 2024], [1992, 2004, 2016]], xFmt: season, yTicks: [0, 20, 40, 60, 80], yFmt: v => `${v}%`, right: [110, 40] }) },
  'players-who-played-in-all-big-five-leagues': W => { const L = { GB1: 'Premier League', IT1: 'Serie A', ES1: 'La Liga', FR1: 'Ligue 1', L1: 'Bundesliga' }, m = {}
    for (const c in L) for (const [i, , , a] of perf(c)) if (a) (m[i] ??= new Set()).add(c)
    const four = Object.values(m).filter(s => s.size === 4)
    return bars(W, { title: 'The league that stops players completing the set', sub: `The one league missing from the ${four.length} careers that reached four of the big five` }, Object.entries(L).map(([c, n]) => [n, four.filter(s => !s.has(c)).length]).sort((a, b) => b[1] - a[1]), { hi: l => l === 'Bundesliga' }) },
  'record-goalscorers-europes-big-five-leagues': W => { const race = (c, n) => cumulative(bySeason(c, n, 4).filter(r => r[1] > 0)).map(([, v], i) => [i + 1, v])
    return lines(W, { title: 'Five records, five very different climbs', sub: 'Career league goals by number of scoring seasons, record holder in each league' }, [
      { name: 'Messi, La Liga 474', color: C.amber, pts: race('ES1', 'Lionel Messi') }, { name: 'Müller, Bundesliga 365', color: C.violet, pts: race('L1', 'Gerd Müller') },
      { name: 'Onnis, Ligue 1 299', color: C.violet, pts: race('FR1', 'Delio Onnis'), dy: 0 }, { name: 'Piola, Serie A 274', color: C.violet, pts: race('IT1', 'Silvio Piola') }, { name: 'Shearer, Prem. League 260', color: C.violet, pts: race('GB1', 'Alan Shearer'), dy: 6 }],
      { xTicks: [[1, 5, 10, 15, 20], [1, 10, 20]], yTicks: [0, 100, 200, 300, 400, 500], right: [184, 78], h: [380, 320], short: { 'Messi, La Liga 474': 'Messi 474', 'Müller, Bundesliga 365': 'Müller 365', 'Onnis, Ligue 1 299': 'Onnis 299', 'Piola, Serie A 274': 'Piola 274', 'Shearer, Prem. League 260': 'Shearer 260' } }) },
  'history-of-the-world-transfer-record': W => { const y = {}; for (const r of fb('transfers').transfers) if (r[4] > 0 && r[5] === 'permanent') { const k = +r[3].slice(0, 4); if (k >= 1990 && k <= 2026) y[k] = Math.max(y[k] || 0, r[4] / 1e6) }
    return columns(W, { title: 'The year that broke the market', sub: 'Most expensive transfer of each year, € million' }, Object.entries(y), { ticks: [0, 50, 100, 150, 200, 250], hi: l => l === '2017', every: [5, 10], labels: { 2001: { text: 'Zidane 77.5', phone: 'Zidane' }, 2009: { text: 'Ronaldo 94', phone: 'Ronaldo' }, 2017: { text: 'Neymar 222', phone: 'Neymar 222' } } }) },
  'most-premier-league-appearances': W => lines(W, { title: 'Three routes past 600 games', sub: 'The top three for Premier League appearances, added up season by season' }, [['Ryan Giggs', C.violet, { dx: -10, dy: -6, anchor: 'end' }], ['Gareth Barry', C.violet, { dx: 0, dy: -16, anchor: 'middle' }], ['James Milner', C.amber, {}]].map(([n, color, pos]) => { const p = cumulative(bySeason('GB1', n, 3).filter(r => r[1] > 0)); return { name: `${n.split(' ')[1]} ${p.at(-1)[1]}`, color, pts: p, ...pos } }), { xTicks: [[1992, 2000, 2008, 2016, 2024], [1992, 2006, 2020]], yTicks: [0, 200, 400, 600, 800], right: [100, 78] }),
  'how-triviverse-football-puzzles-are-made': W => { const m = json('src/data/pointless/questions.generated.json').meta; return bars(W, { title: 'Most questions never make it', sub: 'Football Pointless questions left after each stage of selection' }, [['Ideas considered', m.candidates], ['Passed the quality tests', m.eligible], ['In the game', m.shipped]], { hi: l => l === 'In the game', labelW: [200, 164] }) },
  'do-bigger-countries-have-more-people': W => { const S = geo('stats').countries.filter(d => d.kind === 'country' && d.area && d.population), L = { BD: { hi: true, dx: 11 }, MN: { hi: true, dx: -2, dy: 20, anchor: 'middle' }, RU: { dx: -8, anchor: 'end', dy: 16, desk: true }, IN: { dx: -10, anchor: 'end' }, AU: { dx: 0, dy: 20, anchor: 'middle', desk: true }, GB: { dx: -10, anchor: 'end', name: 'UK' }, SG: { dx: -10, anchor: 'end' }, MC: { dx: 11 }, IS: { dx: 11, desk: true }, US: { dx: 2, dy: -11, anchor: 'middle', desk: true }, TV: { dx: 11 } }
    return scatter(W, { title: 'Bigger usually means more people. Not always', sub: 'Land area and population of 193 countries, 2024. Each step on either axis is ten times the last' }, S.map(d => ({ x: d.area, y: d.population, ...(L[d.code] ? { label: L[d.code].name || CTRY.get(d.code).name, ...L[d.code] } : {}) })),
      { x: { log: true, min: 1, max: 4e7, ticks: W < 500 ? [1, 1e3, 1e6] : [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7], label: 'Land area, km²', fmt: v => v >= 1e6 ? `${v / 1e6}m` : fmt(v) }, y: { log: true, min: 5e3, max: 2.5e9, ticks: [1e4, 1e5, 1e6, 1e7, 1e8, 1e9], label: 'Population', fmt: v => v >= 1e9 ? `${v / 1e9}bn` : v >= 1e6 ? `${v / 1e6}m` : `${v / 1e3}k` }, h: [440, 360] }) },
  'countries-with-no-land-borders': W => { const set = WORLD.countries.map(c => c.code).filter(c => c !== 'AQ' && !neighbours(c).length && CTRY.get(c)); return map(W, { title: 'Countries and territories with no land border', sub: `${set.length} places in our map data. Small islands are marked with a dot` }, { fill: c => set.includes(c) ? C.violet : null, over: u => set.filter(c => { const b = SHAPE.get(c).bb; return Math.max(b[2] - b[0], b[3] - b[1]) < 14 * u }).map(c => { const [x, y] = SHAPE.get(c).lp || centre(c); return `<circle cx="${x}" cy="${y}" r="${4 * u}" fill="${C.violet}" stroke="#0d0b16" stroke-width="${u}"/>` }).join('') }) },
  'countries-with-the-most-neighbours': W => { const R = ['#2d2945', '#4c3d86', '#6d4fc4', '#9a78f5', '#d3c4ff'], bin = n => n === 0 ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4; return map(W, { title: 'Number of land neighbours', sub: 'China and Russia, in orange, are far ahead of everyone else' }, { fill: c => c === 'CN' || c === 'RU' ? C.amber : R[bin(neighbours(c).length)], key: [['0', R[0]], ['1–2', R[1]], ['3–4', R[2]], ['5–6', R[3]], ['7–9', R[4]], ['14+', C.amber]] }) },
  'countries-with-only-one-neighbour': W => { const set = WORLD.countries.map(c => c.code).filter(c => neighbours(c).length === 1), L = { CA: ['Canada', -40, 60], PT: ['Portugal', -70, 0, 'end'], DK: ['Denmark', -20, -42], GB: ['UK', -80, 10, 'end'], LS: ['Lesotho', 40, 70, 'start'], QA: ['Qatar', 30, 60, 'start'], KR: ['South Korea', 50, 10, 'start'], GM: ['Gambia', -50, 20, 'end'], PG: ['Papua New Guinea', 0, 110], BN: ['Brunei', -10, -50], DO: ['Haiti and Dom. Rep.', 60, -30, 'start'] }
    return map(W, { title: 'Countries with exactly one land neighbour', sub: 'Small ones are marked with a dot' }, { fill: c => set.includes(c) ? C.violet : null, over: (u, phone) => set.filter(c => { const b = SHAPE.get(c).bb; return Math.max(b[2] - b[0], b[3] - b[1]) < 16 * u }).map(c => { const [x, y] = SHAPE.get(c).lp || centre(c); return `<circle cx="${x}" cy="${y}" r="${4.5 * u}" fill="${C.violet}" stroke="#0d0b16" stroke-width="${u}"/>` }).join('') + Object.entries(L).filter(([c]) => !phone || ['CA', 'PT', 'LS', 'KR', 'PG', 'GM'].includes(c)).map(([c, [t, dx, dy, anchor]]) => { const [x, y] = SHAPE.get(c).lp || centre(c); if (phone && c === 'KR') return mapText(x + 60, y - 70, t, u, { size: 10.5, anchor: 'middle' }); return mapText(x + dx, y + dy, phone && c === 'PG' ? 'PNG' : t, u, { size: phone ? 10.5 : 12, anchor }) }).join('') }) },
  'longest-overland-journey-most-borders': W => { const route = [...table0Route()], pts = route.map(c => SHAPE.get(c).lp || centre(c)); return map(W, { title: '18 borders, 19 countries, one very long trip', sub: 'The shortest land route from Lesotho to Papua New Guinea, counted in borders' }, { box: [1950, 1020, 1800, 1400], fill: c => c === 'LS' || c === 'PG' ? C.amber : route.includes(c) ? C.violet : null, over: (u, phone) => `<path d="M${pts.map(p => p.join(' ')).join('L')}" fill="none" stroke="#f2f0fa" stroke-width="${2 * u}" stroke-linejoin="round"/>` + pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${(phone ? 3 : 4) * u}" fill="#f2f0fa" stroke="#0d0b16" stroke-width="${1.5 * u}"/>`).join('') + mapText(pts[0][0] + 16 * u, pts[0][1] + 22 * u, 'Lesotho', u, { anchor: 'start' }) + mapText(pts.at(-1)[0], pts.at(-1)[1] + 34 * u, phone ? 'PNG' : 'Papua New Guinea', u) + (phone ? '' : [['EG', 'Egypt', -34, 0], ['AF', 'Afghanistan', 0, -18], ['CN', 'China', 0, -16]].map(([c, t, dx, dy]) => { const p = SHAPE.get(c).lp; return mapText(p[0] + dx * u, p[1] + dy * u, t, u) }).join('')) }) },
}
// The route as the article lists it, so the map and the text can never disagree.
function table0Route() { const a = ARTICLES.find(x => x.slug === 'longest-overland-journey-most-borders'), by = new Map([...CTRY.values()].map(c => [c.name, c.code])); const s = a.body.find(b => b.ol).ol.map(l => l.split(' → ')); return [s[0][0], ...s.map(x => x[1])].map(n => by.get(n) || (() => { throw new Error(`No country: ${n}`) })()) }

// ── Render ──
const wrapSvg = ({ W, H, svg }, scale) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${H * scale}" viewBox="0 0 ${W} ${H}">${svg}</svg>`)
const sizes = existsSync(SIZES) ? JSON.parse(readFileSync(SIZES, 'utf8')) : {}
const only = process.argv.slice(2)
for (const a of ARTICLES) {
  if (only.length && !only.includes(a.slug)) continue
  const make = CHARTS[a.slug]; if (!make) throw new Error(`No chart for ${a.slug}`)
  const d = make(760), m = make(360)
  await sharp(wrapSvg(d, 2)).webp({ quality: 88 }).toFile(path.join(OUT, `${a.slug}.webp`))
  await sharp(wrapSvg(m, 2)).webp({ quality: 88 }).toFile(path.join(OUT, `${a.slug}-m.webp`))
  // Thumbnail: 360×190 of the plot itself, centred when the chart is shorter than that.
  const TH = 190, body = m.H - m.y0 - 30, ty = body < TH ? m.y0 - (TH - body) / 2 : m.y0 - 4
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${TH * 2}" viewBox="0 ${ty} 360 ${TH}"><rect y="${ty}" width="360" height="${TH}" fill="${C.bg}"/><svg y="${Math.max(ty, m.y0 - 6)}" width="360" height="${Math.min(TH, body + 6)}" viewBox="0 ${Math.max(ty, m.y0 - 6)} 360 ${Math.min(TH, body + 6)}">${m.svg}</svg></svg>`)).webp({ quality: 86 }).toFile(path.join(OUT, `${a.slug}-t.webp`))
  sizes[a.slug] = { w: d.W, h: d.H, mw: m.W, mh: m.H }
  // Share image: headline on the left, the phone chart (the taller, simpler one) on the right.
  const k = Math.min(440 / m.W, 560 / m.H), cw = m.W * k, words = a.h1.split(' '), L = ['']
  for (const w of words) { const t = `${L.at(-1)} ${w}`.trim(); if (width(t, 48) > 590 && L.at(-1)) L.push(w); else L[L.length - 1] = t }
  const fs = L.length > 5 ? 42 : 48
  const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0b0a14"/><rect width="1200" height="8" fill="${C.violet}"/>${T(64, 92, `TRIVIVERSE · ${CATEGORIES[a.category].toUpperCase()}`, { size: 22, fill: '#a78bfa', weight: 700 })}${L.map((l, i) => T(64, 172 + i * fs * 1.2, l, { size: fs, fill: '#fff', weight: 700 })).join('')}${T(64, 574, 'triviverse.com/articles', { size: 22, fill: C.mute })}</svg>`
  const chart = await sharp(wrapSvg(m, k)).png().toBuffer()
  await sharp(Buffer.from(og)).composite([{ input: chart, left: Math.round(1200 - 48 - cw), top: Math.round((638 - m.H * k) / 2) }]).png({ palette: true, quality: 90 }).toFile(path.join(OG, `${a.slug}.png`))
  console.error(`  ✓ ${a.slug}`)
}
for (const k of Object.keys(sizes)) if (!ARTICLES.some(a => a.slug === k)) delete sizes[k]
writeFileSync(SIZES, JSON.stringify(sizes, null, 1) + '\n')

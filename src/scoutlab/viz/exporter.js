// Chart export: the same SVG the page draws, rebuilt as a standalone graphic with a title,
// subtitle, source line and optional Scout Lab mark, then saved as SVG or a high-resolution
// PNG. Charts are rendered from the data, never generated as pictures.
//
// The on-screen SVGs are styled with utility classes; a standalone file can't see those, so
// every painted property is copied inline from the live element's computed style first.

export const LAYOUTS = {
  landscape: { label: 'Landscape 16:9', w: 1600, h: 900 },
  square: { label: 'Square 1:1', w: 1080, h: 1080 },
  vertical: { label: 'Vertical 4:5', w: 1080, h: 1350 },
}
export const THEME = { bg: '#0b0a14', panel: '#100e1c', title: '#ecebf2', sub: '#b9b8c6', note: '#8c89a3', brand: '#a78bfa', rule: '#2c2947' }

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Wraps text to lines of at most `max` characters (words kept whole). */
export function wrap(text, max) {
  const out = []
  let line = ''
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    if ((line + ' ' + w).trim().length > max && line) { out.push(line); line = w } else line = (line + ' ' + w).trim()
  }
  if (line) out.push(line)
  return out
}

/**
 * Where everything goes on the canvas: header, chart box (aspect kept), footer.
 * `aspect` is the chart's width / height.
 */
export function exportLayout(layout, aspect, { title, subtitle, brand = true, source } = {}) {
  const L = LAYOUTS[layout] || LAYOUTS.landscape
  const pad = Math.round(L.w * 0.05)
  const titleSize = Math.round(L.w * (layout === 'landscape' ? 0.03 : 0.042))
  const subSize = Math.round(titleSize * 0.52)
  const titleLines = wrap(title, Math.floor((L.w - 2 * pad) / (titleSize * 0.5)))
  const subLines = wrap(subtitle, Math.floor((L.w - 2 * pad) / (subSize * 0.52)))
  const headerH = titleLines.length * titleSize * 1.15 + (subLines.length ? subLines.length * subSize * 1.45 + subSize * 0.6 : 0)
  const footH = brand || source ? subSize * 2.6 : 0
  const top = pad + headerH + subSize
  const availW = L.w - 2 * pad, availH = L.h - top - pad - footH
  let cw = availW, ch = cw / aspect
  if (ch > availH) { ch = availH; cw = ch * aspect }
  return { ...L, pad, titleSize, subSize, titleLines, subLines, chart: { x: (L.w - cw) / 2, y: top, w: cw, h: ch }, footY: L.h - pad + subSize * 0.2 }
}

/** The finished standalone SVG document as a string. `inner` is the chart's own markup. */
export function composeSvg({ inner, viewBox, layout = 'landscape', title, subtitle, source, brand = true, background = THEME.bg }) {
  const [, , vw, vh] = viewBox
  const g = exportLayout(layout, vw / vh, { title, subtitle, brand, source })
  const font = "Inter, 'Helvetica Neue', Arial, sans-serif"
  const lines = []
  let y = g.pad + g.titleSize
  g.titleLines.forEach(t => { lines.push(`<text x="${g.pad}" y="${y}" font-size="${g.titleSize}" font-weight="700" fill="${THEME.title}">${esc(t)}</text>`); y += g.titleSize * 1.15 })
  y += g.subSize * 0.35
  g.subLines.forEach(t => { lines.push(`<text x="${g.pad}" y="${y}" font-size="${g.subSize}" fill="${THEME.sub}">${esc(t)}</text>`); y += g.subSize * 1.45 })
  const foot = []
  if (source) foot.push(`<text x="${g.pad}" y="${g.footY}" font-size="${Math.round(g.subSize * 0.78)}" fill="${THEME.note}">${esc(source)}</text>`)
  if (brand) foot.push(`<text x="${g.w - g.pad}" y="${g.footY}" text-anchor="end" font-size="${Math.round(g.subSize * 0.8)}" font-weight="800" letter-spacing="2" fill="${THEME.brand}">TRIVIVERSE SCOUT LAB</text>`)
  const bg = background === 'transparent' ? '' : `<rect width="100%" height="100%" fill="${background}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.w}" height="${g.h}" viewBox="0 0 ${g.w} ${g.h}" font-family="${font}">${bg}${lines.join('')}`
    + `<svg x="${g.chart.x.toFixed(1)}" y="${g.chart.y.toFixed(1)}" width="${g.chart.w.toFixed(1)}" height="${g.chart.h.toFixed(1)}" viewBox="${viewBox.join(' ')}" overflow="visible">${inner}</svg>`
    + `${foot.join('')}</svg>`
}

const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-size', 'font-weight', 'font-family', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order', 'stroke-linejoin', 'stroke-linecap']

/** Copies the live SVG with every painted property inlined, minus hit areas and hidden bits. */
export function standaloneMarkup(svg) {
  const clone = svg.cloneNode(true)
  const src = [svg, ...svg.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')]
  src.forEach((el, k) => {
    const d = dst[k]
    if (!d || !el.getAttribute) return
    if (el.getAttribute('data-export') === 'skip') { d.setAttribute('data-drop', '1'); return }
    const cs = getComputedStyle(el)
    const keep = PAINT.map(p => [p, cs.getPropertyValue(p)]).filter(([, v]) => v && v !== 'normal' && v !== 'auto')
    const t = cs.getPropertyValue('transform')
    let style = keep.map(([p, v]) => `${p}:${v}`).join(';')
    if (t && t !== 'none' && !el.getAttribute('transform')) style += `;transform:${t};transform-box:${cs.getPropertyValue('transform-box') || 'view-box'};transform-origin:${cs.getPropertyValue('transform-origin')}`
    if (cs.display === 'none' || cs.visibility === 'hidden') d.setAttribute('data-drop', '1')
    d.setAttribute('style', style)
    d.removeAttribute('class')
  })
  clone.querySelectorAll('[data-drop]').forEach(n => n.remove())
  const vb = (svg.getAttribute('viewBox') || `0 0 ${svg.clientWidth} ${svg.clientHeight}`).split(/[\s,]+/).map(Number)
  return { inner: clone.innerHTML, viewBox: vb }
}

const fileName = s => (String(s || 'scout-lab-chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'scout-lab-chart')

function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Saves the chart. format: 'svg' or 'png'; PNG is drawn at `scale` times the layout size. */
export async function exportChart(svg, { format = 'png', layout = 'landscape', title, subtitle, source, brand = true, background, scale = 2 }) {
  const { inner, viewBox } = standaloneMarkup(svg)
  const doc = composeSvg({ inner, viewBox, layout, title, subtitle, source, brand, background })
  const name = `${fileName(title)}-${layout}`
  if (format === 'svg') return download(new Blob([doc], { type: 'image/svg+xml' }), `${name}.svg`)
  const L = LAYOUTS[layout] || LAYOUTS.landscape
  const img = new Image()
  img.decoding = 'async'
  const url = URL.createObjectURL(new Blob([doc], { type: 'image/svg+xml' }))
  try {
    await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = url })
    const canvas = document.createElement('canvas')
    canvas.width = L.w * scale; canvas.height = L.h * scale
    const ctx = canvas.getContext('2d')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0, L.w, L.h)
    const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'))
    download(blob, `${name}.png`)
  } finally { URL.revokeObjectURL(url) }
}

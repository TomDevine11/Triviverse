// Journey by Mediavine adds two fixed ad columns ("gutters", ~300px each) down the
// sides of wide screens. It decides they fit by measuring the reading text, not the
// page, and it doesn't take them down on in-app navigation. On the hub (and any page
// wider than its text) they cover the game cards, and even when empty they swallow
// clicks meant for the games.
//
// This guard measures the page's widest centred column after every render, route
// change and resize, and hides the gutters while they would overlap it. Where there
// is room, they stay. Pure layout: it never touches an ad's contents.

const GUTTER = 312 // gutter width + Journey's 5px edge inset + a little air
const CLASS = 'tv-no-gutters'

function contentBounds() {
  let left = Infinity
  let right = -Infinity
  for (const el of document.querySelectorAll('#root [class*="max-w-"]')) {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.width >= window.innerWidth - 8) continue
    if (r.left < left) left = r.left
    if (r.right > right) right = r.right
  }
  return { left, right }
}

function check() {
  const body = document.body
  if (!document.querySelector('.ad_gutter')) return body.classList.remove(CLASS)
  const { left, right } = contentBounds()
  const clash = left < GUTTER || right > window.innerWidth - GUTTER
  body.classList.toggle(CLASS, clash)
}

export function startGutterGuard() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return
  let queued = false
  const schedule = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; check() })
  }
  // Route changes and re-renders show up as mutations under #root; the gutters
  // themselves are added straight to <body>.
  const root = document.getElementById('root')
  if (root) new MutationObserver(schedule).observe(root, { childList: true, subtree: true })
  new MutationObserver(schedule).observe(document.body, { childList: true })
  window.addEventListener('resize', schedule)
  schedule()
}

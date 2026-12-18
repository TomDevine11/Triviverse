// `npm run scout-lab-growth [-- --days 28 --rpm 5]` — is Scout Lab growing, and does it pay
// for its data? GA4 (traffic, sources, page types, engagement events, returning visitors) and
// Search Console (impressions, clicks, queries) for /scout-lab only, then a commercial view
// against the £39/month TheStatsAPI subscription.
//
// Honest caveats, printed with the numbers:
//  • GA4 logs every SPA navigation twice (memory: ga4-pageview-double-count), so page views are
//    divided by PV_DOUBLE_COUNT for the "real" figure. Sessions and users are unaffected.
//  • Scout Lab is ad-free (Tom, 2026-12-18), so revenue is an estimate of what ads *would*
//    earn at --rpm (£ per 1,000 real page views). Replace with Journey's real RPM when known.
//  • AI referrals are only visible when the assistant passes a referrer (ChatGPT, Perplexity,
//    Claude, Gemini, Copilot usually do); answers read without a click leave no trace.
import { config, capabilities } from './lib/config.mjs'
import { heading, table, num, pct, round } from './lib/format.mjs'
import { AI_SOURCES, channelOf, pageType } from './scout-lab-growth-lib.mjs'

const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : dflt }
const days = arg('days', 28)
const RPM = arg('rpm', 5) // £ per 1,000 real page views: an assumption until measured
const COST = 39 // £/month, TheStatsAPI
const PV_DOUBLE_COUNT = 1.7

const caps = capabilities()
if (!caps.ga4 && !caps.searchConsole) {
  console.log('Neither GA4 nor Search Console is configured. See scripts/seo/SETUP.md.')
  process.exit(0)
}

const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0)
const group = (rows, keyOf, fields) => {
  const out = new Map()
  for (const r of rows) {
    const k = keyOf(r), o = out.get(k) || Object.fromEntries([['key', k], ...fields.map(f => [f, 0])])
    for (const f of fields) o[f] += r[f] || 0
    out.set(k, o)
  }
  return [...out.values()].sort((a, b) => b[fields[0]] - a[fields[0]])
}

console.log(heading(`SCOUT LAB GROWTH — last ${days} days`))
let realPv = null

if (caps.ga4) {
  const { ga4Run } = await import('./lib/google.mjs')
  const lab = { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/scout-lab' } } }
  const landLab = { filter: { fieldName: 'landingPage', stringFilter: { matchType: 'BEGINS_WITH', value: '/scout-lab' } } }
  const [pages, sources, nvr, events, daily] = await Promise.all([
    ga4Run({ dimensions: ['pagePath'], metrics: ['screenPageViews', 'activeUsers', 'userEngagementDuration'], days, limit: 10000, dimensionFilter: lab }),
    ga4Run({ dimensions: ['sessionSource', 'sessionMedium', 'landingPage'], metrics: ['sessions', 'engagedSessions'], days, limit: 10000, dimensionFilter: landLab }),
    ga4Run({ dimensions: ['newVsReturning'], metrics: ['activeUsers', 'sessions'], days, dimensionFilter: landLab }),
    ga4Run({ dimensions: ['eventName'], metrics: ['eventCount'], days, limit: 50, dimensionFilter: { filter: { fieldName: 'eventName', stringFilter: { matchType: 'PARTIAL_REGEXP', value: '^(scoutlab_|studio_)' } } } }),
    ga4Run({ dimensions: ['date'], metrics: ['screenPageViews'], days, limit: 400, dimensionFilter: lab, orderBy: { dimension: { dimensionName: 'date' }, desc: false } }),
  ])
  const pv = sum(pages, 'screenPageViews')
  realPv = pv / PV_DOUBLE_COUNT
  console.log(`\n  Page views ${num(pv)} reported (≈${num(Math.round(realPv))} real) · active users ${num(sum(pages, 'activeUsers'))} (summed by page, overcounts people) · sessions starting on Scout Lab ${num(sum(sources, 'sessions'))}`)

  console.log('\n  Where Scout Lab visitors come from (sessions that land on a Scout Lab page):')
  const ch = group(sources.map(r => ({ ...r, ch: channelOf(r) })), r => r.ch, ['sessions', 'engagedSessions'])
  console.log(table(ch.map(r => ({ ch: r.key, s: num(r.sessions), e: pct(r.sessions ? r.engagedSessions / r.sessions : null) })),
    [{ key: 'ch', label: 'Channel' }, { key: 's', label: 'Sessions', align: 'right' }, { key: 'e', label: 'Engaged', align: 'right' }]))
  const ai = group(sources.filter(r => AI_SOURCES.test(r.sessionSource)), r => r.sessionSource, ['sessions'])
  if (ai.length) console.log(table(ai.map(r => ({ src: r.key, s: num(r.sessions) })), [{ key: 'src', label: 'AI assistant' }, { key: 's', label: 'Sessions', align: 'right' }]))

  console.log('\n  By page type:')
  const types = group(pages.map(r => ({ ...r, t: pageType(r.pagePath) })), r => r.t, ['screenPageViews', 'userEngagementDuration', 'activeUsers'])
  console.log(table(types.map(r => ({ t: r.key, v: num(r.screenPageViews), sec: `${round(r.userEngagementDuration / Math.max(1, r.activeUsers), 0)}s` })),
    [{ key: 't', label: 'Page type' }, { key: 'v', label: 'Views', align: 'right' }, { key: 'sec', label: 'Engaged/user', align: 'right' }], { max: 20 }))

  console.log('\n  Top landing pages:')
  const land = group(sources, r => r.landingPage, ['sessions', 'engagedSessions'])
  console.log(table(land.map(r => ({ p: r.key, s: num(r.sessions) })), [{ key: 'p', label: 'Landing page' }, { key: 's', label: 'Sessions', align: 'right' }], { max: 15 }))

  console.log('\n  Engagement events:')
  console.log(events.length ? table(events.map(r => ({ e: r.eventName, n: num(r.eventCount) })), [{ key: 'e', label: 'Event' }, { key: 'n', label: 'Count', align: 'right' }])
    : '  (none yet: scoutlab_share, scoutlab_compare, scoutlab_ask, studio_open and studio_export started on 2026-12-18)')

  const ret = nvr.find(r => r.newVsReturning === 'returning')
  console.log(`\n  Returning visitors: ${num(ret?.activeUsers ?? 0)} of ${num(sum(nvr, 'activeUsers'))} users`)
  if (daily.length > 7) {
    const last7 = sum(daily.slice(-7), 'screenPageViews'), prev7 = sum(daily.slice(-14, -7), 'screenPageViews')
    console.log(`  Last 7 days ${num(last7)} views vs previous 7 ${num(prev7)}${prev7 ? ` (${last7 >= prev7 ? '+' : ''}${pct((last7 - prev7) / prev7)})` : ''}`)
  }
} else console.log('\n  GA4 not configured: no traffic numbers.')

if (caps.searchConsole) {
  const { gscQuery } = await import('./lib/google.mjs')
  const f = [{ dimension: 'page', operator: 'contains', expression: '/scout-lab' }]
  const [byPage, byQuery] = await Promise.all([
    gscQuery({ dimensions: ['page'], days, rowLimit: 5000, filters: f }),
    gscQuery({ dimensions: ['query'], days, rowLimit: 50, filters: f }),
  ])
  console.log(`\n  Google Search: ${num(sum(byPage, 'impressions'))} impressions, ${num(sum(byPage, 'clicks'))} clicks, ${num(byPage.length)} Scout Lab pages seen`)
  const byType = group(byPage.map(r => ({ ...r, t: pageType(new URL(r.page).pathname) })), r => r.t, ['impressions', 'clicks'])
  console.log(table(byType.map(r => ({ t: r.key, i: num(r.impressions), c: num(r.clicks) })), [{ key: 't', label: 'Page type' }, { key: 'i', label: 'Impr.', align: 'right' }, { key: 'c', label: 'Clicks', align: 'right' }]))
  if (byQuery.length) console.log(table(byQuery.map(r => ({ q: r.query, i: num(r.impressions), c: num(r.clicks), p: round(r.position) })), [{ key: 'q', label: 'Query' }, { key: 'i', label: 'Impr.', align: 'right' }, { key: 'c', label: 'Clicks', align: 'right' }, { key: 'p', label: 'Pos', align: 'right' }], { max: 20 }))
} else console.log('\n  Search Console not configured.')

console.log(heading('COMMERCIAL VIEW'))
if (realPv != null) {
  const monthly = realPv * (30 / days)
  const est = (monthly / 1000) * RPM
  const breakEven = (COST / RPM) * 1000
  console.log(`  Real page views, per 30 days: ≈${num(Math.round(monthly))}`)
  console.log(`  If Scout Lab carried ads at £${RPM} RPM: ≈£${round(est, 2)}/month against £${COST} data cost (${pct(est / COST)} covered)`)
  console.log(`  Break-even at that RPM: ≈${num(Math.round(breakEven))} real page views a month`)
  console.log('  Scout Lab is ad-free by decision; this is what ads would earn, not revenue. Set --rpm from the Journey dashboard.')
} else console.log('  Needs GA4.')
console.log(`\n  (${config.siteUrl})`)

// Crawler policy, written into robots.txt by scripts/prerender.mjs. One place to change it.
//
// Search engines and AI *search/answer* agents may crawl everything: they fetch pages to show
// or cite them, which is how people find us. AI *training* crawlers copy pages into model
// training sets; Scout Lab's data is licensed (TheStatsAPI), so they are kept out of
// /scout-lab/ (Tom's decision, 2026-12-18). The trivia games stay open to everyone.
//
// Edit the lists or the paths; robots.txt follows on the next build.

/** Paths AI training crawlers may not fetch. */
export const TRAINING_BLOCKED_PATHS = ['/scout-lab/']

/** AI training crawlers (vendor documentation, December 2026). */
export const TRAINING_BOTS = [
  'GPTBot', // OpenAI training
  'ClaudeBot', 'anthropic-ai', // Anthropic training
  'Google-Extended', // Gemini training (does not affect Google Search or AI Overviews)
  'Applebot-Extended', // Apple training (Applebot itself still crawls for search)
  'CCBot', // Common Crawl, a common training source
  'Bytespider', // ByteDance
  'Meta-ExternalAgent', // Meta training
  'cohere-training-data-crawler',
  'Amazonbot',
]

/** AI search and answer agents: allowed everywhere, listed for documentation and tests. */
export const SEARCH_AGENTS = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'DuckAssistBot']

export function robotsTxt(siteUrl, sitemaps = ['/sitemap.xml']) {
  let out = 'User-agent: *\nAllow: /\n'
  if (TRAINING_BLOCKED_PATHS.length) {
    out += `\n# AI training crawlers: not Scout Lab's licensed data (see src/seo/crawlers.js)\n`
    for (const bot of TRAINING_BOTS) out += `User-agent: ${bot}\n`
    for (const p of TRAINING_BLOCKED_PATHS) out += `Disallow: ${p}\n`
    out += 'Allow: /\n'
  }
  out += '\n' + sitemaps.map(s => `Sitemap: ${siteUrl}${s}`).join('\n') + '\n'
  return out
}

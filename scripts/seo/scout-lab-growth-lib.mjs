// Pure helpers for scripts/seo/scout-lab-growth.mjs (tested in test/scoutlab-growth.test.js).
export const AI_SOURCES = /chatgpt|openai|perplexity|claude\.ai|anthropic|gemini\.google|bard|copilot|you\.com|phind|deepseek|meta\.ai/i
export const SOCIAL_SOURCES = /t\.co|twitter|x\.com|reddit|facebook|instagram|tiktok|youtube|whatsapp|linkedin|threads|bsky|discord|telegram/i
export function channelOf({ sessionSource: src = '', sessionMedium: med = '' }) {
  if (AI_SOURCES.test(src)) return 'AI assistants'
  if (med === 'organic') return 'Search'
  if (SOCIAL_SOURCES.test(src) || /social/.test(med)) return 'Social'
  if (src === '(direct)') return 'Direct'
  return 'Other referral'
}
export function pageType(path) {
  const m = /^\/scout-lab(?:\/([^/?]+))?(?:\/([^/?]+))?/.exec(path) || []
  if (!m[1]) return 'Home'
  if (m[1] === 'players') return 'Player page'
  if (m[1] === 'similar') return m[2] ? 'Similar-to page' : 'Similarity tool'
  if (m[1] === 'teams') return m[2] && m[2] !== 'compare' ? 'Club page' : m[2] ? 'Team compare' : 'Team map'
  return { ask: 'Ask', studio: 'Content Studio', recruitment: 'Recruitment', explore: 'Explorer', types: 'Player types', archetypes: 'Player types', similarity: 'Similarity tool' }[m[1]] || 'Other'
}


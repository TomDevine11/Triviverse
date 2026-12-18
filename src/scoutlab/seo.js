// Head data for the Scout Lab routes: used by the app and by scripts/scout-lab/prerender.mjs.
import { SITE_URL } from '../seo/seoConfig.js'

// Launched 2026-12-18 (Tom). Set to false to take Scout Lab back out of search: pages then
// carry noindex and leave the sitemap, llms.txt and the site navigation.
export const LISTED = true

export const LAB_ROUTES = [
  {
    path: '/scout-lab', name: 'Scout Lab',
    title: 'Scout Lab: football player similarity, styles and stats | Triviverse',
    h1: 'Every player leaves a fingerprint',
    description: 'Find the players who play most alike across the Premier League, La Liga, Serie A, the Bundesliga and Ligue 1 since 2015. Style fingerprints, shot maps, heatmaps and careers.',
    body: ['Scout Lab turns more than 13,000 matches from Europe’s top five leagues into a style profile for every outfield player and every team, season by season: the Premier League from 2015/16 (teams from 2014/15) and the other four leagues from 2020/21.',
      'Find the closest statistical match to any player in any season, see how a career changed, explore shot maps and heatmaps, and let an algorithm sort a league into playing styles.'],
  },
  {
    path: '/scout-lab/similar', name: 'Similar players',
    title: 'Similar players: who plays like Wirtz, Yamal or Rodri? | Triviverse Scout Lab',
    h1: 'Who plays like…?',
    description: 'Pick a player and season and find their closest statistical matches across five leagues and 13 seasons. Change what matters and the results change with it.',
    body: ['Choose any player-season and a nearest-neighbour search compares it with every other one across 23 statistics, each measured against its own league and season.',
      'Change the emphasis on shooting, creating, passing, dribbling, defending or duels, or limit the search by league, era, position or age.'],
  },
  {
    path: '/scout-lab/types', name: 'Player types',
    title: 'Player types: football styles found by an algorithm | Triviverse Scout Lab',
    h1: 'What kinds of player are there?',
    description: 'K-Means clustering sorts a league-season’s regulars into playing styles from their numbers alone. Pick any top-five league and season since 2015.',
    body: ['An algorithm groups players by how they play, without knowing their positions. Choose a league and season, change the number of groups and see why each player landed where they did.'],
  },
  {
    path: '/scout-lab/explore', name: 'Stat explorer',
    title: 'Football stat explorer: plot any two player stats | Triviverse Scout Lab',
    h1: 'Plot any stat against any other',
    description: 'Scatter any two per-90 player stats for any top-five league season and find the players who break the pattern.',
    body: ['Choose two of 23 statistics, a league and a season, and every regular appears on the chart. See how strongly the stats are linked, who is best at both and who outperforms the trend.'],
  },
  {
    path: '/scout-lab/teams', name: 'Team styles',
    title: 'Team style map: how every top-five club has played | Triviverse Scout Lab',
    h1: 'Every team-season on one map',
    description: 'Every Premier League, La Liga, Serie A, Bundesliga and Ligue 1 team-season on one style map. Find the closest historical equivalent of any team, the most unusual sides and the biggest changes.',
    body: ['Each team-season is scored on control, directness, chance creation, shot quality, defending and duels, against its own league that season, and placed on a map beside the teams that played most like it.',
      'Ask the map questions: which teams were most direct, which relied on set pieces, which created plenty and scored little, and which relegated sides played like a top-four team.'],
  },
  {
    path: '/scout-lab/teams/compare', name: 'Compare teams',
    title: 'Compare two teams’ playing styles | Triviverse Scout Lab',
    h1: 'Two teams, side by side',
    description: 'Put any two top-five team-seasons side by side: style fingerprints, every stat with its league percentile, and a separate strip for how good each team was.',
    body: ['Style and level are kept apart, so two teams can play the same way at very different levels.'],
  },
  {
    path: '/scout-lab/recruitment', name: 'Recruitment Lab',
    title: 'Recruitment Lab: replacements, younger versions and squad needs | Triviverse Scout Lab',
    h1: 'Recruitment Lab',
    description: 'Find replacements for any player, today’s younger versions of a star, players whose output outstrips their estimated value, and the gaps in any top-five squad.',
    body: ['Every player in a current top-five squad with his role, performance in that role, age, estimated market value and contract, linked to his career and transfers.'],
  },
  {
    path: '/scout-lab/ask', name: 'Ask Scout Lab',
    title: 'Ask a football question, get an analytical report | Triviverse Scout Lab',
    h1: 'Ask a football question',
    description: 'Type a question about players, teams or the transfer market and get a report built from league data: closest matches, playing styles, market value, squad needs, with charts and the method shown.',
    body: ['Questions are matched to analyses Scout Lab can run; every number comes from the data, and anything the data can’t answer is said plainly.'],
  },
  {
    path: '/scout-lab/studio', name: 'Content Studio',
    title: 'Content Studio: turn football analysis into videos and carousels | Triviverse Scout Lab',
    h1: 'Content Studio',
    description: 'Turn a Scout Lab finding into a TikTok, Reels or YouTube video or an Instagram carousel, built from the real data with animated charts, captions and optional narration.',
    body: ['Storyboards are written from the analysis itself; every number on screen comes from the data.'],
  },
  {
    path: '/scout-lab/recruitment/replace', name: 'Find a replacement',
    title: 'Find a replacement for any footballer | Triviverse Scout Lab',
    h1: 'Find a replacement',
    description: 'Pick a player and get current top-five players who do the same job, ranked on role, performance, age, estimated value and team context, weighted your way.',
    body: ['Candidates are judged on five separate components, each shown, so you can see why a player ranks where he does.'],
  },
  {
    path: '/scout-lab/recruitment/younger', name: 'Find the younger version',
    title: 'Who is the next Rodri? Find the younger version | Triviverse Scout Lab',
    h1: 'Find the younger version',
    description: 'Compare today’s young players with an established star at the same age, and see what happened to earlier players who looked like him.',
    body: ['Players are compared at the same age, never with the star’s peak years.'],
  },
  {
    path: '/scout-lab/recruitment/market', name: 'Market opportunities',
    title: 'Football market opportunities: output against estimated value | Triviverse Scout Lab',
    h1: 'Market opportunities',
    description: 'Players whose estimated market value is well below or above what their output, age, league, role and contract usually carry.',
    body: ['A cross-validated model sets each player’s estimated value against players with similar output. Big gaps are worth a second look, not a verdict.'],
  },
  {
    path: '/scout-lab/recruitment/squad', name: 'Squad audit',
    title: 'Squad audit for every top-five club | Triviverse Scout Lab',
    h1: 'Squad audit',
    description: 'Thin positions, weak links in the numbers, reliance on one player and possible style mismatches for every current top-five club.',
    body: ['Each finding says what kind of problem it is and shows the numbers behind it.'],
  },
  {
    path: '/scout-lab/recruitment/shortlist', name: 'Shortlist',
    title: 'Your shortlist | Triviverse Scout Lab',
    h1: 'Shortlist',
    description: 'The players you’ve saved from the recruitment tools, with why, kept in your browser.',
    body: ['Saved in this browser only.'],
  },
]

export const labRoute = path => LAB_ROUTES.find(r => r.path === path) || (path.startsWith('/scout-lab/players/')
  ? { ...LAB_ROUTES[0], path, title: 'Player profile | Triviverse Scout Lab', name: 'Player profile' }
  : path.startsWith('/scout-lab/teams/') ? { ...LAB_ROUTES[0], path, title: 'Team profile | Triviverse Scout Lab', name: 'Team profile' } : LAB_ROUTES[0])
export const absolute = path => `${SITE_URL}${path}`

export const metaTags = r => [
  { name: 'description', content: r.description },
  { name: 'robots', content: LISTED ? 'index, follow' : 'noindex, follow' },
  { property: 'og:type', content: 'website' },
  { property: 'og:site_name', content: 'Triviverse' },
  { property: 'og:title', content: r.title },
  { property: 'og:description', content: r.description },
  { property: 'og:url', content: absolute(r.path) },
  { name: 'twitter:card', content: 'summary' },
  { name: 'twitter:title', content: r.title },
  { name: 'twitter:description', content: r.description },
]

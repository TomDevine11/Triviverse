// Head data for the Scout Lab routes: used by the app and by scripts/scout-lab/prerender.mjs.
import { SITE_URL } from '../seo/seoConfig.js'

// Unlisted while Tom decides how to launch it: pages work, but carry noindex and stay
// out of the sitemap and the site's navigation. Set to true to launch.
export const LISTED = false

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

// Head data for the Scout Lab routes: used by the app and by scripts/scout-lab/prerender.mjs.
import { SITE_URL } from '../seo/seoConfig.js'

// Unlisted while Tom decides how to launch it: pages work, but carry noindex and stay
// out of the sitemap and the site's navigation. Set to true to launch.
export const LISTED = false

export const LAB_ROUTES = [
  {
    path: '/scout-lab', name: 'Scout Lab',
    title: 'Scout Lab: football analytics you can play with | Triviverse',
    h1: 'Football, measured touch by touch',
    description: 'Find players with matching styles and let an algorithm sort the Premier League into playing styles. Real 2017/18 event data, explained in plain English.',
    body: ['Scout Lab is an interactive football analytics laboratory built on every recorded event from all 380 Premier League matches of the 2017/18 season.',
      'Two experiments: find the players with the most similar statistical profiles, and watch a clustering algorithm discover playing styles without being told any positions.'],
  },
  {
    path: '/scout-lab/similarity', name: 'Player similarity',
    title: 'Player similarity: who plays like De Bruyne? | Triviverse Scout Lab',
    h1: 'Who plays like…?',
    description: 'Pick a Premier League player from 2017/18 and find their closest statistical matches. Change what matters and the results change with it.',
    body: ['Choose a player and a nearest-neighbour search compares them with every other outfield player across 27 statistics, from expected assists to defensive duels.',
      'Change the emphasis on creativity, passing, ball progression, shooting, defending or involvement and the search runs again.'],
  },
  {
    path: '/scout-lab/archetypes', name: 'Archetypes',
    title: 'Player archetypes: football styles found by an algorithm | Triviverse Scout Lab',
    h1: 'What kinds of player are there?',
    description: 'K-Means clustering sorts 306 Premier League players into playing styles from their numbers alone. Explore the map and see why each player belongs.',
    body: ['An algorithm groups Premier League players by how they play, without knowing their positions. Explore the map, change the number of groups and see why each player landed where they did.'],
  },
]

export const labRoute = path => LAB_ROUTES.find(r => r.path === path) || LAB_ROUTES[0]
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

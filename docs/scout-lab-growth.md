# Scout Lab growth: what exists, what was built, how we'll know

Written 2026-12-18 for the "Growth, SEO, AI Discoverability & Traffic Strategy" brief.
Decisions taken by Tom the same day:
- launch publicly as **Scout Lab**;
- defer the public API until TheStatsAPI confirms redistribution;
- let AI search agents in, but keep AI training crawlers out of Scout Lab;
- keep Scout Lab ad-free during the growth push.

The commercial bar is the £39/month TheStatsAPI subscription.

## 1. Audit: what already existed (reused, not rebuilt)

| Area | Before this work |
|---|---|
| Rendering | Every Triviverse route is prerendered to static HTML with its own head, then the SPA takes over. Scout Lab hub pages were prerendered too. Player and team pages were app-only: a bare shell, `noindex`. |
| Indexing | Scout Lab was `noindex` everywhere (`LISTED = false`), absent from the sitemap and from llms.txt, and unlinked from the main site. |
| robots / sitemap / llms.txt | robots.txt allowed everyone; sitemap.xml and llms.txt / llms-full.txt were generated from the trivia routes (`scripts/prerender.mjs`, `scripts/seo/llms.mjs`). |
| Share images | A Cloudflare Worker renders share images at the edge with Satori (`worker/og.js`), used by trivia challenges and leagues. |
| Analytics | GA4 (page views via the SPA, plus a few game events); Search Console, Bing and Clarity reporting scripts in `scripts/seo/`. GA4 double-counts SPA page views (×1.7). |
| Content tools | Ask (question → report) and Content Studio (video/carousel export), from PRs #123 and #125. |
| Saved state | Recruitment shortlist in localStorage. |
| URLs | `/scout-lab/players/<numeric id>?season=`, `/scout-lab/similar?player=<id:season>` (query-only), `/scout-lab/teams/<id>`. |

**Demand check (Google autocomplete, `npm run seo-suggest`).** People search for:
- "players similar to rodri / declan rice / caicedo / bruno fernandes / vitinha / nico paz";
- "rodri stats", "rodri passing stats", "rodri season stats";
- "saka vs foden / olise / palmer";
- "player comparison football" and "similar football players".

The first two match exactly what Scout Lab can answer from its data. Nothing on Triviverse targeted them.

## 2. What was built (PR: Scout Lab launch)

### Permanent, crawlable pages (Phase 1.3 + Phase 2)
`scripts/scout-lab/pages.mjs` runs inside the build. It loads the real `lab.js`, `engine.js` and `teams.js` through Vite's SSR loader, so the pages' numbers are the app's numbers. It writes these pages:

| Page | Count | Contents |
|---|---|---|
| `/scout-lab/players/<name>-<id>` | 3,844 (every player with a 900-minute season) | identity, club, league and season; standout and weakest percentiles; six style dimensions; season-by-season table; six closest matches; method and attribution |
| `/scout-lab/similar/<name>-<id>` | 2,946 (regular since 2022/23, or 4+ regular seasons) | the 10 closest players (one season each); what makes the closest alike and different; matches in other leagues; younger matches; how the score works |
| `/scout-lab/teams/<name>-<id>` | 151 clubs | finish and record; six style dimensions; every season; regulars; most similar team-seasons |

All of them have:
- a unique title and description;
- a canonical URL;
- `index, follow, max-image-preview:large`;
- JSON-LD (`ProfilePage`/`Person`, `WebPage`/`ItemList`, `SportsTeam`, `BreadcrumbList`);
- a share image;
- internal links (club → players → similar → players).

Each page averages about 10 KB, and the build takes about 14 s.

Pages are kept off what would be thin. Below this bar there is no player page:
- no page for a player without a 900-minute season;
- no page per season (one player page covers every season);
- no page per filter combination;
- no pair pages: "X vs Y" demand is for famous pairs, which the similar pages and the interactive comparison serve.

How the URLs work:
- **Slugs.** `src/scoutlab/slug.js`. Only the trailing id is read back, so old numeric links still open.
- **Worker routing.** `worker/index.js` serves the prerendered file when it exists. Anything else falls back to the noindex app shell: a bare id, or a player below the bar.
- **First load.** The app keeps the prerendered head on first load (`ScoutLabApp.jsx`), so the title, description and JSON-LD survive hydration.

### Technical SEO and AI discoverability (Phases 1.1, 1.2)
- **Launch switch.** `LISTED = true` in `src/scoutlab/seo.js`. Setting it back to false re-applies noindex and removes Scout Lab from the sitemap and llms.txt.
- **Sitemap.** `sitemap-scout-lab.xml` has about 6,950 URLs and is listed in robots.txt.
- **Crawler policy.** It lives in one file, `src/seo/crawlers.js`.
  - Everyone may crawl everything.
  - Named AI *training* crawlers are disallowed from `/scout-lab/`: GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended, Bytespider, Meta-ExternalAgent, Cohere's training crawler and Amazonbot.
  - AI *search* agents are unaffected: OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot. Google-Extended does not affect Google Search or AI Overviews.
- **llms.txt / llms-full.txt** gain a Scout Lab section: coverage, method, how the match score works, the URL patterns, the sitemap, and how to attribute. The full file also lists 80 popular similar pages.
- **Links in.** The Triviverse home page has a Scout Lab card, and the site footer and every prerendered page's link list include Scout Lab.
- **Not claimed:** llms.txt and crawler access do not guarantee AI citations. Being the most specific, best-structured page for "players similar to X" is the realistic lever.

### Social distribution (Phase 4)
- **Share images.** `/og/sl.png`, rendered at the edge and cached for a week:
  - a player card (three standout percentiles);
  - a "similar players" card (top three matches with scores);
  - a hub card for each Scout Lab section.
  Shared links preview properly on WhatsApp, X, Reddit and iMessage.
- **Share button.** On player, club, similar, team-compare and Ask report pages. It uses the phone's share sheet, or copies the link on desktop. From the similarity tool, the shared link is the permanent page, so it carries the preview.
- **Content Studio** (PR #125) already turns any of these into TikTok/Reels/YouTube video or an Instagram carousel.
- **Post ideas.** `npm run scout-lab-ideas` writes `docs/scout-lab-ideas.md`. Each idea has its numbers, a page link and a Studio link that builds the video. There are four kinds:
  - stars and their unexpected statistical doubles (for example, Haaland's closest match this season is Schick);
  - near-identical players in different leagues;
  - young players with the most 90th-percentile stats (Güler, Yamal, Endrick…);
  - defenders leading their league in attacking stats (Dimarco, Ryerson…).
  Nothing is posted automatically.

### Retention (Phase 6)
- **Recently viewed.** Players and clubs you open appear at the top of the Scout Lab home, stored in this browser only.
- **Existing.** The recruitment shortlist already saves players.

### Measurement (Phase 7)
- **New GA4 events.** `scoutlab_share` (type, method), `scoutlab_compare`, `scoutlab_ask` (intent, or unanswerable / no_data), `studio_open` (template, intent) and `studio_export` (format, kind, template).
- **`npm run scout-lab-growth [-- --days 28 --rpm 5]`**, Scout Lab only. It reports:
  - page views, raw and corrected for the double count;
  - sessions by channel: Search, AI assistants (ChatGPT, Perplexity, Claude, Gemini, Copilot…), Social, Direct;
  - page types and top landing pages;
  - engagement events and returning visitors;
  - Search Console impressions, clicks and queries by page type;
  - a commercial view against £39.
- **Not an in-app dashboard.** Analytics would be public on a public site, and the script costs nothing.
- **Logged as EXP-011** in `docs/seo/experiments.json`, before shipping.

**Baseline (28 days to 2026-12-18, while unlisted):**
- about 127 real page views a month and 7 sessions;
- zero search impressions.

**Break-even:** at an assumed £5 RPM, ads would need about 7,800 real Scout Lab page views a month to cover £39. Replace that RPM with Journey's real figure.

## 3. How success will be measured

| Question | Where | 14 days | 30 days |
|---|---|---|---|
| Are the pages indexed? | Search Console → Pages; `scout-lab-growth` "pages seen" | several hundred seen | 1,000+ seen |
| Do they get impressions on "players similar to …" and "… stats"? | `scout-lab-growth` queries by page type | first impressions | rising weekly |
| Do AI assistants send visitors? | "AI assistants" channel | any | a steady trickle |
| Do shared links get clicked? | `scoutlab_share` events and Social sessions | first shares | a share rate on par with the trivia games (~0.5%) |
| Do people come back? | returning users on Scout Lab | baseline | rising |
| Does it pay for the data? | commercial view | — | trend toward ~7,800 real views/month |

## 4. Deferred, and why

- **Public API and MCP server (Phase 3): deferred by decision.** TheStatsAPI's written OK covers showing derived data on the website. An API hands data to third parties, which their terms may treat as redistribution. Estimated market values come from Transfermarkt and must never go out through an API.
  - Once TheStatsAPI confirms, the build already produces everything an API needs: profiles, percentiles, similarity lists and team styles.
  - The proposed shape is static versioned JSON served from the Worker. Endpoints: `/api/v1/players/:id`, `/similar/:id`, `/teams/:id`, plus leaders. Each response carries attribution and method fields and has a rate limit.
  - The MCP server would wrap those endpoints with five tools: `find_similar_players`, `get_player_profile`, `compare_players`, `find_players_by_statistics` and `get_league_leaders`.
  - Draft question for Tom to send (not sent):

    > Hi, we use your football data on triviverse.com/scout-lab (derived statistics: per-90 values, league percentiles and similarity scores, with attribution). Would you be happy for us to offer those derived figures through a free, rate-limited public JSON API and an MCP server for AI assistants, with attribution to TheStatsAPI on every response? We would not expose your raw match or event data. Are there terms or limits you'd want us to apply?

- **Embeddable widgets:** blocked by the same licence question as the API, because an embed is redistribution on someone else's site.
- **Saved comparisons, watchlists, notifications:** need accounts or email. Not worth it until there is a returning audience to serve. Recently viewed and the shortlist cover the first step.
- **Pair pages ("Saka vs Foden"):** possible later for the pairs people actually search, picked from Search Console queries once the pages are indexed. That is better than guessing thousands.
- **Team pages per season:** one page per club for now.

## 5. Distribution (Phase 5): where to take it, by hand

No automated posting, and no posting on Tom's behalf. Each post should lead with one finding and link the page. The finding is the content; the link is the source.

- **Reddit:**
  - r/FantasyPL and r/fantasypremierleague: "who's similar to X but cheaper" is a constant question, so the similar pages answer it directly.
  - r/soccer: OC posts only, with a chart image from the Studio; read the self-promotion rules first.
  - r/FootballManagerGames: replacement and similar-player finds.
  - r/footballanalytics, plus the club subreddits for club-specific finds.
- **X:** reply with a finding plus a link when people ask "who plays like X". Football analytics accounts quote-post interesting charts.
- **TikTok / Reels / Shorts:** Content Studio videos from `docs/scout-lab-ideas.md`, posted manually as with the trivia shorts.
- **Newsletters and creators:** football analytics newsletters and scouting YouTubers. Offer the "doubles" and "twins" findings as story ideas with a link, and the method page for credibility.
- **University football analytics societies:** the method is open, and the similarity tool's weighting is a teaching aid. A short note to society leads.

## 6. Monetisation options, in order of realism

1. **Display ads** (Journey) once traffic is real. Measure retention before and after on a holdout, because Scout Lab users stay longer than trivia players.
2. **Custom scouting reports.** The Ask and Studio output, done to order, for creators or semi-pro clubs. Manual, no build needed.
3. **API access**, if TheStatsAPI allows it: a free tier with a paid higher rate limit.
4. **Premium features** (saved shortlists across devices, exports): only after there is a returning audience.

No paywall or ads until the 30-day numbers are in.

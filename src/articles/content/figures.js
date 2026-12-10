// Alt text and captions for the chart under each article's opening paragraph.
// The images come from scripts/articles/charts.mjs (`npm run article-charts`).
// Alt text says what the chart shows, not what it looks like.
export const FIGURES = {
  'champions-league-all-time-top-scorers': {
    alt: 'Scatter chart of Champions League goals against games for every player with 30 or more goals. Erling Haaland, with 61 goals in 60 games, is the only one above the line for a goal a game.',
    caption: 'Ronaldo and Messi are far above everyone on total goals. Haaland is the only player above the line.',
  },
  'premier-league-record-goalscorer-for-every-club': {
    alt: 'Chart comparing the record Premier League scorer and the second-highest scorer at each 2026/27 club. Newcastle has the widest gap, 148 for Alan Shearer against 54. Hull, Brentford and Nottingham Forest have some of the narrowest.',
    caption: 'The longer the line, the safer the record. Newcastle’s gap is the widest: Shearer’s 148 against Alexander Isak’s 54.',
  },
  'players-who-won-the-league-in-the-most-countries': {
    alt: 'Bar chart: 142 players won the league in three countries, 28 in four and 3 in five.',
    caption: 'Each extra country cuts the list sharply.',
  },
  'most-capped-players-and-top-scorers-by-country': {
    alt: 'Chart of the caps record and goals record for 13 national teams. Portugal leads both, with 234 caps and 146 goals. Italy has the widest gap, 176 caps against 35 goals.',
    caption: 'Italy has one of the highest caps records here and the lowest goals record.',
  },
  'premier-league-club-record-signings': {
    alt: 'Chart of the record fee paid and the record fee received by each 2026/27 Premier League club. Thirteen of the 20 clubs have received more for one player than they have ever paid.',
    caption: 'Where the orange dot is on the right, the club has sold a player for more than it has ever spent on one. That is true of 13 of the 20.',
  },
  'premier-league-journeymen': {
    alt: 'Bar chart of Premier League players by number of clubs: 3,531 played for one, 1,057 for two, 389 for three, 168 for four, 51 for five, 19 for six, 5 for seven and 1 for eight.',
    caption: 'The six players at the bottom of this chart are the subject of this article.',
  },
  'premier-league-one-club-men': {
    alt: 'Timeline of the Premier League careers of the 15 one-club players with the most appearances, from Ryan Giggs (1992 to 2014, 632 games) to Jason Dodd (1992 to 2005, 329 games).',
    caption: 'Giggs played in each of the Premier League’s first 22 seasons.',
  },
  'most-premier-league-goals-in-a-season': {
    alt: 'Column chart of the top scorer’s total in every Premier League season. It is lowest at 18 in 1997/98 and 1998/99 and highest at 36 in 2022/23.',
    caption: 'The winning total has been as low as 18 and as high as 36, exactly double.',
  },
  'players-who-played-for-both-rivals': {
    alt: 'Bar chart of players who appeared in the Premier League for both clubs in a rivalry: Arsenal and Chelsea 19, Newcastle and Sunderland 12, Chelsea and Tottenham 10, Villa and Birmingham 7, Liverpool and Everton 6, Manchester United and Manchester City 5, Arsenal and Tottenham 4, Liverpool and Manchester United 2.',
    caption: 'Nearly ten times as many players have crossed between Arsenal and Chelsea as between Liverpool and Manchester United.',
  },
  'top-premier-league-scorer-from-every-country': {
    alt: 'Line chart of the share of Premier League goals scored by English players, falling from 69% in 1992/93 to 26% in 2025/26.',
    caption: 'Most of the fall came in the first ten years. There is more on this further down.',
  },
  'players-who-played-in-all-big-five-leagues': {
    alt: 'Bar chart of the league missing from the careers of 104 players who played in four of the big five: Bundesliga 43, Ligue 1 22, La Liga 21, Serie A 10, Premier League 8.',
    caption: 'Of the 104 players who got as far as four leagues, 43 were missing only the Bundesliga.',
  },
  'record-goalscorers-europes-big-five-leagues': {
    alt: 'Line chart of career goals by season for the five league record holders: Messi 474 in La Liga, Müller 365 in the Bundesliga, Onnis 299 in Ligue 1, Piola 274 in Serie A and Shearer 260 in the Premier League.',
    caption: 'Messi started slowest of the five. He had 54 La Liga goals after five seasons, and Shearer had 137 in the Premier League.',
  },
  'history-of-the-world-transfer-record': {
    alt: 'Column chart of the most expensive transfer in each year from 1990 to 2026, in euros. Neymar’s 222 million in 2017 is far above every other year.',
    caption: 'Every year is shown here, including those left out of the table below.',
  },
  'most-premier-league-appearances': {
    alt: 'Line chart of Premier League appearances over time for Ryan Giggs, who reached 632, Gareth Barry, 653, and James Milner, 658.',
    caption: 'The three climbed at almost the same pace. Milner started ten years after Giggs and finished 26 games ahead.',
  },
  'how-triviverse-football-puzzles-are-made': {
    alt: 'Bar chart of Football Pointless questions at each stage: 1,824 ideas considered, 140 passed the quality tests, 124 in the game.',
    caption: 'About one idea in fifteen made it into Football Pointless.',
  },
  'do-bigger-countries-have-more-people': {
    alt: 'Scatter chart of land area against population for 193 countries. Larger countries generally have more people, but Bangladesh has far more people than its size suggests and Mongolia far fewer.',
    caption: 'Each dot is a country. Bangladesh and Mongolia sit on opposite edges of the crowd.',
  },
  'countries-with-no-land-borders': {
    alt: 'World map highlighting 76 countries and territories with no land border, including Australia, Japan, New Zealand, Madagascar, Iceland, Greenland and many small islands.',
    caption: 'The map includes territories such as Greenland as well as sovereign states.',
  },
  'countries-with-the-most-neighbours': {
    alt: 'World map shaded by number of land neighbours. China and Russia have 14 or more. Brazil, DR Congo and Germany have nine.',
    caption: 'The palest countries have seven to nine neighbours. They cluster in central Europe and across the middle of Africa.',
  },
  'countries-with-only-one-neighbour': {
    alt: 'World map highlighting the countries and territories with exactly one land neighbour, including Canada, Portugal, Denmark, the UK, Gambia, Lesotho, Qatar, South Korea, Brunei and Papua New Guinea.',
    caption: 'Canada dominates the map, but most countries with one neighbour are small.',
  },
  'longest-overland-journey-most-borders': {
    alt: 'Map of the shortest overland route from Lesotho to Papua New Guinea, running north through Africa to Egypt, east through the Middle East and Afghanistan to China, then south through Laos, Thailand, Malaysia and Indonesia.',
    caption: 'The line joins the middle of each country on the route. It is a chain of borders, not a road.',
  },
}

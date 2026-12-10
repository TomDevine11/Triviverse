// Article published 10 December 2026. It replaces three generic World Bank lists
// (biggest/smallest, density, life expectancy), whose URLs 301 here: see
// src/seo/retired.js. The pair percentages were worked out from
// src/geography/data/stats.generated.json (2024 figures, updated 2026-10-08) by
// comparing every pair of the 193 sovereign states that have all four figures.
// They are not recomputed automatically: edit them by hand.

const WB = 'Statistics are the World Bank’s World Development Indicators for 2024 (population SP.POP.TOTL, land area AG.LND.TOTL.K2, population density EN.POP.DNST, life expectancy SP.DYN.LE00.IN), licensed CC BY 4.0 and retrieved on 8 October 2026. These are the figures [Outrank](/geography/outrank) uses. Area is land area, so lakes and inland water are left out.'

export const GEOGRAPHY_DEC = [
  {
    slug: 'do-bigger-countries-have-more-people',
    category: 'geography',
    published: '2026-12-10',
    title: 'Do bigger countries have more people? 18,528 pairs compared | Triviverse',
    h1: 'Do bigger countries have more people? We compared every pair',
    dek: 'Pick two countries at random and the larger one has more people 82% of the time. But the one with more people is the more crowded one only 48% of the time. You would do as well tossing a coin.',
    description: 'We compared all 18,528 pairs of countries on area, population, density and life expectancy. Size predicts population 82% of the time. More people rarely means more crowded.',
    games: [
      { href: '/geography/outrank', label: 'Outrank: is it higher or lower?' },
      { href: '/geography/borderline', label: 'Borderline: name the country from its outline' },
    ],
    body: [
      { p: 'In [Outrank](/geography/outrank) you see two countries and say whether the second one’s population, area, density or life expectancy is higher or lower than the first’s. Most people play it with a rule of thumb: big countries have lots of people, countries with lots of people are crowded, and people live longest where there is plenty of room. We wanted to know how good those rules are.' },
      { p: 'So we tested them. There are 193 sovereign states with a World Bank figure for all four statistics, which makes 18,528 possible pairs. For each pair we asked a simple question: does the country that is higher on one measure also come out higher on the other? If two measures have nothing to do with each other, the answer should be yes about half the time.' },
      { table: {
        caption: 'How often the country that is higher on the first measure is also higher on the second, across 18,528 pairs',
        head: ['If a country has…', 'does it also have…', 'Yes'], numeric: [2],
        rows: [
          ['more land', 'more people?', '82%'],
          ['more people per km²', 'longer life expectancy?', '56%'],
          ['more people', 'more people per km²?', '48%'],
          ['more people', 'longer life expectancy?', '48%'],
          ['more land', 'longer life expectancy?', '44%'],
          ['more land', 'more people per km²?', '30%'],
        ],
      } },
      { h2: 'The one rule that works' },
      { p: 'Land area is a good guide to population. Say “the bigger one” every time and you will be right on more than four pairs in five. It works because countries vary so much in size. Russia has nearly eight million times as much land as Monaco, and over a range like that, land wins.' },
      { p: 'The other 18% is where it gets interesting. These are some of the widest misses among well-known countries.' },
      { table: {
        caption: 'Pairs where the much smaller country has more people',
        head: ['Bigger country', 'Smaller country', 'Land: times bigger', 'People: smaller one has'], numeric: [2, 3],
        rows: [
          ['Russia', 'Bangladesh', '126×', '1.2× as many'],
          ['Canada', 'Bangladesh', '68×', '4.2× as many'],
          ['Australia', 'Bangladesh', '59×', '6.4× as many'],
          ['Mongolia', 'Netherlands', '46×', '5.1× as many'],
          ['Australia', 'United Kingdom', '32×', '2.5× as many'],
          ['Mongolia', 'South Korea', '16×', '15× as many'],
          ['Iceland', 'Malta', '320×', '1.5× as many'],
        ],
      } },
      { p: 'Bangladesh appears again and again. It has 174 million people, the eighth-largest population in the world, on about 130,000 square kilometres. That is a little over half the land of the United Kingdom. It is flat, well watered and covered in some of the most fertile soil on Earth, at the mouths of the Ganges and the Brahmaputra. Mongolia, Australia and Canada appear on the other side for the opposite reason: most of their land is too dry or too cold to farm.' },
      { h2: 'More people does not mean more crowded' },
      { p: 'This is the result that surprised us. If one country has more people than another, the chance that it is also the more densely populated of the two is 48%, slightly worse than a guess.' },
      { p: 'The two ideas feel like the same thing, and that is the trap. China has 1.41 billion people, more than twenty times as many as the United Kingdom, but the UK is nearly twice as crowded: 286 people per square kilometre against 150. The United States has the third-largest population in the world and 37 people per square kilometre. Rwanda, with a small fraction of the people, has 600.' },
      { p: 'The rule does not get much better if you ignore the small countries. Among the 31 countries with more than 50 million people, the more populous of a pair is the more crowded one 56% of the time.' },
      { table: {
        caption: 'The most and least crowded countries, people per km² (2024)',
        head: ['Most crowded', 'Per km²', 'Least crowded', 'Per km²'], numeric: [1, 3],
        rows: [
          ['Monaco', '18,537', 'Mongolia', '2.3'],
          ['Singapore', '8,329', 'Australia', '3.5'],
          ['Bahrain', '1,986', 'Namibia', '3.7'],
          ['Malta', '1,805', 'Iceland', '3.8'],
          ['Maldives', '1,771', 'Guyana', '3.9'],
          ['Bangladesh', '1,333', 'Suriname', '4.0'],
        ],
      } },
      { h2: 'Want the crowded one? Pick the small one' },
      { p: 'There is a rule for density, and it runs backwards. The country with more land is the more crowded one only 30% of the time, so picking the *smaller* country is right 70% of the time. The densest list above shows why. Five of the six are city-states or small islands. Little countries tend to be one city and its surroundings. Big countries have room for deserts, forests and mountains where nobody lives, and all of that empty land counts.' },
      { p: 'That also means national density can mislead. Australia’s 3.5 people per square kilometre describes a place almost no Australian lives in. Most of them live in large coastal cities. The figure is really a measure of the land that nobody uses.' },
      { h2: 'Life expectancy ignores all of it' },
      { p: 'None of the other three measures tells you much about how long people live. More people: 48%. More land: 44%. More crowded: 56%, which is the best of a poor set and may owe something to wealthy city-states. The figures at either end show how mixed the picture is.' },
      { table: {
        caption: 'Highest and lowest life expectancy at birth, years (2024)',
        head: ['Highest', 'Years', 'Lowest', 'Years'], numeric: [1, 3],
        rows: [
          ['Monaco', '86.5', 'Nigeria', '54.6'],
          ['San Marino', '85.8', 'Chad', '55.2'],
          ['Kuwait', '84.6', 'Central African Republic', '57.7'],
          ['Switzerland', '84.4', 'South Sudan', '57.7'],
          ['Liechtenstein', '84.2', 'Lesotho', '57.8'],
          ['Andorra', '84.2', 'Somalia', '59.0'],
        ],
      } },
      { p: 'Nigeria is one of the biggest countries in Africa by population and Lesotho is one of the smaller ones, and they are three years apart. Japan is crowded and Sweden is not, and they are level at 84. What separates the two columns is income, health care and conflict, and in particular how many children survive their first years. None of that can be read off a map.' },
      { p: 'There are good surprises in the middle of the range too. Costa Rica (81.0) is ahead of the United States (78.9). So are Albania (79.8) and Chile (81.4). If you are playing Outrank and tempted to pick the richer country, the United States is the one to be careful with.' },
      { h2: 'Half the world lives in seven countries' },
      { p: 'One reason intuition fails is that we mostly hear about very large countries, and very large countries are not typical. India, China, the United States, Indonesia, Pakistan, Nigeria and Brazil hold just over half of the world’s people between them. The middle country of the 195 with a population figure has about nine million, roughly the size of Austria.' },
      { table: {
        caption: 'The five largest countries by land and by population (2024)',
        head: ['By land', 'Million km²', 'By population', 'Million people'], numeric: [1, 3],
        rows: [
          ['Russia', '16.4', 'India', '1,451'],
          ['China', '9.4', 'China', '1,409'],
          ['United States', '9.1', 'United States', '340'],
          ['Canada', '8.8', 'Indonesia', '283'],
          ['Brazil', '8.4', 'Pakistan', '251'],
        ],
      } },
      { p: 'At the other end, Monaco is the smallest of the 193 by land, at 2.1 square kilometres, and Tuvalu has the fewest people, 9,646. Vatican City is smaller than both, but the World Bank publishes no figures for it, so it is not in our comparison.' },
      { h2: 'How to use this in Outrank' },
      { ul: [
        '*Population:* go with the bigger country unless it is mostly desert, steppe or ice.',
        '*Density:* go with the smaller country. Ignore how many people it has.',
        '*Area:* think of the globe, not the wall map. Most maps stretch countries near the poles and shrink those near the equator.',
        '*Life expectancy:* forget size altogether and think about wealth, health care and recent wars.',
      ] },
      { cta: { href: '/geography/outrank', label: 'Play today’s Outrank' } },
    ],
    sources: [
      WB,
      'Method: we took the 193 sovereign states with a World Bank figure for all four statistics and compared every pair, 18,528 in total. A pair counts as a “yes” when the same country is higher on both measures. Pairs of countries are treated equally, whatever their size. Population figures alone exist for 195 states, which is the number used for the middle country.',
    ],
  },
]

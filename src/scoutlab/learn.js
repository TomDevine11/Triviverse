// Every explanation in Scout Lab, in one place. `short` opens in a popover next to the
// term; `maths` is the exact version for anyone who wants it.
export const LEARN = {
  neighbours: {
    title: 'Nearest neighbours',
    short: 'Picture every player as a point, placed by their stats. Similar players sit close together. To find matches, we measure from one player to everyone else and list the closest.',
    maths: 'Exact k-nearest neighbours over 27 standardised statistics. It checks every player, with no shortcuts.',
  },
  gap: {
    title: 'Closest overall',
    short: 'Goes through the stats one by one, measures the gap between two players on each, and averages the gaps. It cares about how much a player does as well as how they do it.',
    maths: 'Weighted city-block (L1) distance: Σ wᵢ · |aᵢ − bᵢ|, where a and b are standard scores.',
  },
  cosine: {
    title: 'Same shape',
    short: 'Cosine similarity compares the pattern of strengths and weaknesses and ignores how extreme they are. A quieter version of the same player still counts as a match.',
    maths: 'Σ wᵢaᵢbᵢ ÷ √(Σ wᵢaᵢ² · Σ wᵢbᵢ²): the cosine of the angle between two profiles. 100 means the same direction, 0 means unrelated.',
  },
  score: {
    title: 'What the match score means',
    short: 'On “Closest overall”, 100 is an identical profile and 0 is the average gap between two random players. It isn’t a percentage chance, and it says nothing about who is better.',
    maths: 'score = 100 × (1 − distance ÷ average distance between two reference players).',
  },
  self: {
    title: 'Why nobody scores 90',
    short: 'Form and opponents change. Compare a player’s odd-numbered matches with their own even-numbered ones and the typical score is only 66. So a match in the high 50s is very close.',
  },
  standard: {
    title: 'Putting stats on one scale',
    short: 'A player might make 60 passes but 0.2 expected assists. To compare them fairly, every stat becomes “how far from average, compared with the usual spread”.',
    maths: 'z = (value − mean) ÷ standard deviation, from the 306 outfield players with 900+ minutes, limited to ±3 so one freak number can’t take over.',
  },
  weights: {
    title: 'Emphasis',
    short: 'All six areas start with an equal say. Turn one up and gaps there count for more, so the search really is re-run. Turn it to zero and it’s ignored.',
    maths: 'Each area’s weight is shared equally between its stats, then all weights are scaled to add up to 1.',
  },
  percentile: {
    title: 'Percentiles',
    short: 'A percentile says how many players someone beats. 90th means higher than 90 out of 100. Higher isn’t always better: a high “how far upfield” just means they play further forward.',
  },
  minutes: {
    title: 'Why minutes matter',
    short: 'One great afternoon can make a substitute look like a superstar. The fewer the minutes, the more a number is luck. 900 minutes is ten full matches.',
  },
  orbit: {
    title: 'Reading the orbit',
    short: 'Closer to the middle means a closer match. The direction shows what sets a player apart from the other matches shown: someone towards Shooting shoots more than the rest of this group.',
    maths: 'Distance from the centre is exact, and the rings are labelled. Direction sums up six differences, so treat it as a rough guide. Badges are nudged so they don’t overlap.',
  },
  clustering: {
    title: 'Clustering',
    short: 'The computer gets the numbers and one instruction: sort these players into groups that are as alike as possible. Nobody tells it what a full-back or a striker is.',
    maths: 'K-Means, run from 60 different starting points. We keep the run with the tightest groups.',
  },
  kmeans: {
    title: 'How K-Means sorts players',
    short: 'Pick a few players as starting points. Everyone joins the nearest one. Move each centre to the middle of its group. Repeat until nobody switches.',
  },
  pca: {
    title: 'How 27 stats become a map',
    short: 'You can’t draw 27 dimensions. PCA finds the two directions that spread the players out most and draws those. It’s like choosing the best angle for a photo of something 3-D.',
    maths: 'Principal component analysis. Some information is always lost, so players who look close here can still differ in ways the map doesn’t show. The groups use all 27 stats.',
  },
  chooseK: {
    title: 'How many groups are there?',
    short: 'There’s no single right answer, because playing styles blend into each other. Repeatability asks: if we remove a fifth of the players and start again, do the same groups come back?',
    maths: 'Mean adjusted Rand index over 30 refits on random 80% samples. 100% means identical groups, 0% means no better than chance.',
  },
  twin: {
    title: 'The blind test',
    short: 'We split each player’s season into odd and even matches and treated the halves as strangers. Then we searched for one half among everyone’s other halves.',
    maths: 'Some of the signal comes from the team: both halves share the same team-mates and manager. So this shows the profiles are consistent, not that style is independent of the team.',
  },
  xg: {
    title: 'Expected goals, built here',
    short: 'We trained a model on 42,499 shots from five leagues to learn how often a shot from each distance and angle goes in. When it says 37%, the real figure is 37%.',
    maths: 'Logistic regression on distance, angle, header, free kick and counter-attack. Ten-fold cross-validated AUC 0.78.',
  },
}

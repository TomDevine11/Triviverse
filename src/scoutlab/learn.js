// Every explanation in Scout Lab, in one place. `short` opens in a popover next to the
// term; `maths` is the exact version for anyone who wants it.
export const LEARN = {
  neighbours: {
    title: 'Nearest neighbours',
    short: 'Picture every player as a point, placed by their stats. Similar players sit close together. To find matches, we measure from one player to everyone else and list the closest.',
    maths: 'Exact k-nearest neighbours over 23 standardised statistics. It checks every player-season, with no shortcuts.',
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
    short: 'Form and opponents change. Compare a player’s odd-numbered matches with their own even-numbered ones and the typical score is only 51. So a match in the 50s or 60s is very close.',
  },
  standard: {
    title: 'Putting stats on one scale',
    short: 'A player might make 60 passes but 0.2 assists. To compare them fairly, every stat becomes “how far from average, compared with the usual spread”, against the regulars in that player’s own league and season.',
    maths: 'z = (value − mean) ÷ standard deviation, from the outfield players with 900+ minutes in the same league-season, limited to ±3 so one freak number can’t take over.',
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
    title: 'How 23 stats become a map',
    short: 'You can’t draw 23 dimensions. PCA finds the two directions that spread the players out most and draws those. It’s like choosing the best angle for a photo of something 3-D.',
    maths: 'Principal component analysis. Some information is always lost, so players who look close here can still differ in ways the map doesn’t show. The groups use all 23 stats.',
  },
  chooseK: {
    title: 'How many groups are there?',
    short: 'There’s no single right answer, because playing styles blend into each other. Repeatability asks: if we remove a fifth of the players and start again, do the same groups come back?',
    maths: 'Mean adjusted Rand index over 10 refits on random 80% samples. 100% means identical groups, 0% means no better than chance.',
  },
  twin: {
    title: 'The blind test',
    short: 'We split each player’s season into odd and even matches and treated the halves as strangers. Then we searched for one half among everyone’s other halves.',
    maths: 'Some of the signal comes from the team: both halves share the same team-mates and manager. So this shows the profiles are consistent, not that style is independent of the team.',
  },
  xg: {
    title: 'Expected goals (xG)',
    short: 'How likely a shot was to go in, judged by thousands of similar shots: where it was taken, how, and from what kind of chance. 0.30 means a chance scored about three times in ten. Add them up and you get how many goals a player “should” have scored.',
    maths: 'xG values come from the data provider and exist from 2022/23. For earlier seasons we show shot locations without xG rather than estimate it.',
  },
  fingerprint: {
    title: 'Reading a fingerprint',
    short: 'Six areas of play, each scored against the regulars in the same league and season. The dashed ring is average; further out is more. Stats like being dribbled past are turned round, so further out is always the good direction.',
    maths: 'Each spoke is the mean standard score of that area’s stats, clipped at ±1.6 for drawing.',
  },
  heatmap: {
    title: 'Heatmaps',
    short: 'Every recorded touch over the season, gathered into a grid. It shows where a player actually spends their time, which positions on a team sheet often don’t.',
    maths: 'From the data provider, for players with 450+ minutes. Available for the Premier League from 2018/19 and some recent seasons elsewhere.',
  },
  correlation: {
    title: 'Correlation',
    short: 'How closely two stats rise and fall together, from −1 (one up, the other down) through 0 (no link) to 1 (move in step). A link isn’t a cause: both can follow a third thing, like position.',
    maths: 'Pearson’s r across the players shown.',
  },
  teamMap: {
    title: 'The team style map',
    short: 'Every team-season has six style scores. The map squeezes those six into two directions, the two along which teams differ most, so teams that played alike land near each other.',
    maths: 'Principal component analysis of the six dimension scores over every placed team-season. Axis words come from each component’s largest loadings.',
  },
  teamStyle: {
    title: 'Team style, and the match score',
    short: 'Eighteen team stats, each turned into “how far from that league’s average, that season”, grouped into six equal dimensions. Two teams match when the gaps between them are small. 100 is identical; 0 is no closer than two random team-seasons.',
    maths: 'Weighted city-block distance over standard scores (within league-season, clipped at ±3); each dimension weighs one sixth. score = 100 × (1 − distance ÷ average distance between two random team-seasons on the same stats).',
  },
  teamStrength: {
    title: 'Style and strength',
    short: 'Style alone ignores how good a team was. Strength mode adds a seventh dimension (points per match, goal difference per match and share of the shots, each against the team’s own league) so the closest team is also similarly dominant.',
    maths: 'The six style dimensions share 6/7 of the weight; the three strength measures share the remaining 1/7. Dominance is relative to the league, so it doesn’t say which league was stronger.',
  },
  teamLuck: {
    title: 'Finishing and luck',
    short: 'From 2022/23, goals are set against the provider’s expected goals. Before that there is no xG for every match, so we compare how often a team scored from its big chances and box shots with its league’s average.',
    maths: 'Expected from big chances = big chances × (league goals ÷ league big chances), over the matches with big chances recorded. All goals count, including penalties.',
  },
  teamHalves: {
    title: 'First half and second half',
    short: 'The provider splits most team stats by half. Goals by half come from half-time scores in the Premier League, and elsewhere from the minute of each goal, but only in matches whose recorded goals add up to the final score.',
  },
  squadShare: {
    title: 'Who carried the team',
    short: 'Each player’s share of the team’s league total for a stat: minutes, shots, goals, key passes, dribbles, tackles plus interceptions, or touches. Summed from the players’ own match stats.',
  },
  setPieces: {
    title: 'Set-piece reliance',
    short: 'The share of a team’s non-penalty shots that came from corners, free kicks, throw-ins and other set plays. It is kept out of the six style dimensions and shown on its own.',
    maths: 'Only for seasons where every match’s shots are recorded (at least 90% of matches).',
  },
  roles: {
    title: 'Roles',
    short: 'Thirteen roles, each a pattern in the numbers: a stopper centre-back clears, heads and contests; a deep-lying playmaker sees lots of the ball and passes it. Each player is scored on the roles open to his position, against his own position group in his own league-season. The best fit is his role; a close second is shown too.',
    maths: 'Role fit = the mean of the role’s listed standard scores (signed), within position group and league-season, plus heatmap width and height where a heatmap exists. Clear: the best role leads the next by 0.5+; likely: 0.25+; otherwise mixed. One step less sure under 900 minutes or without a heatmap for a wide role.',
  },
  replaceScore: {
    title: 'How candidates are ranked',
    short: 'Five scores out of 100, each shown: role and style (his role mix and whole profile against the target’s), performance in the role, age against your band, estimated value against your budget, and how alike his team played to yours. The overall is their weighted average, with your weights; a score with no data drops out instead of counting as zero.',
    maths: 'Role and style = mean of role-mix similarity and 23-stat profile similarity (100 = identical, 0 = no closer than a random pair). Performance = mean percentile among the role’s regulars on its key numbers. Age = 100 inside the band, 20 less per year outside. Affordability = 100 up to a quarter of the budget, falling to 40 at the budget; with no budget, against the target’s value on a log scale. Context = Team Lab style similarity.',
  },
  marketValue: {
    title: 'Estimated market value',
    short: 'The data provider’s estimate of what a player is worth, downloaded on 18 December 2026. It is an estimate, not a price: transfer fees are reported separately and never mixed with it.',
  },
  destination: {
    title: 'Your club',
    short: 'Choose a club and team context compares each candidate’s team with how your club plays this season. Where your club is well above its league on a style dimension, each candidate shows how he does on the stats that style leans on.',
  },
  younger: {
    title: 'The younger version',
    short: 'Today’s players at about the same age as the star in the season you picked, compared on the same 23 standardised statistics. Nothing from later in the star’s career is used.',
    maths: 'Age is age on 1 September of each season. Similarity is the same as Similar players (100 = identical, 0 = no closer than a random pair).',
  },
  marketModel: {
    title: 'Typical value for the output',
    short: 'A model learns how estimated values usually relate to performance in role, share of minutes, age, league, role, years left on the contract and team strength. Each player’s typical value is predicted without his own value in the training data. The gap is his estimate divided by that typical value.',
    maths: 'Ordinary least squares on log(value), five-fold cross-validated with folds fixed by player id.',
  },
  squadAudit: {
    title: 'What the audit can and can’t say',
    short: 'It compares the squad with other top-five squads and the players with others in their role. It can show that a position is thin or that a first choice’s numbers are low. It can’t see injuries, instructions, form, character or the manager’s plans, so every finding is a question to look into, not a verdict.',
  },
  identity: {
    title: 'Matching two data sources',
    short: 'Stats come from TheStatsAPI and transfers from Transfermarkt. Players are matched on name, clubs and seasons in common, nationality and date of birth. Unclear cases are left unlinked rather than guessed.',
  },
}

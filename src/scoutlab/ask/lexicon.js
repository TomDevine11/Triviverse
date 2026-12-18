// The question engine's vocabulary: how football people say things, mapped to what the data
// calls them. Adding a synonym here teaches every intent at once. All keys are folded
// (lower case, accents removed), as the parser folds the question.

/** Common nicknames and short forms → the club's name in our data. */
export const CLUB_ALIASES = {
  'man utd': 'Manchester United', 'man united': 'Manchester United', 'manchester utd': 'Manchester United', mufc: 'Manchester United', 'united': 'Manchester United',
  'man city': 'Manchester City', mcfc: 'Manchester City', city: 'Manchester City',
  spurs: 'Tottenham Hotspur', tottenham: 'Tottenham Hotspur', villa: 'Aston Villa', wolves: 'Wolverhampton', forest: 'Nottingham Forest', 'nottm forest': 'Nottingham Forest',
  newcastle: 'Newcastle United', 'west ham': 'West Ham United', brighton: 'Brighton & Hove Albion', leeds: 'Leeds United', leicester: 'Leicester City', palace: 'Crystal Palace',
  barca: 'Barcelona', 'fc barcelona': 'Barcelona', 'real': 'Real Madrid', madrid: 'Real Madrid', atleti: 'Atlético Madrid', atletico: 'Atlético Madrid', 'atletico madrid': 'Atlético Madrid',
  betis: 'Real Betis', sociedad: 'Real Sociedad', 'la real': 'Real Sociedad', bilbao: 'Athletic Club', 'athletic bilbao': 'Athletic Club', girona: 'Girona FC', celta: 'Celta Vigo',
  bayern: 'FC Bayern München', 'bayern munich': 'FC Bayern München', 'bayern munchen': 'FC Bayern München', dortmund: 'Borussia Dortmund', bvb: 'Borussia Dortmund',
  leverkusen: 'Bayer 04 Leverkusen', 'bayer leverkusen': 'Bayer 04 Leverkusen', leipzig: 'RB Leipzig', gladbach: "Borussia M'gladbach", 'monchengladbach': "Borussia M'gladbach",
  frankfurt: 'Eintracht Frankfurt', stuttgart: 'VfB Stuttgart', wolfsburg: 'VfL Wolfsburg', freiburg: 'SC Freiburg', hoffenheim: 'TSG Hoffenheim', bremen: 'SV Werder Bremen', 'werder bremen': 'SV Werder Bremen',
  'union berlin': '1. FC Union Berlin', mainz: '1. FSV Mainz 05', augsburg: 'FC Augsburg', schalke: 'FC Schalke 04', koln: '1. FC Köln', cologne: '1. FC Köln', heidenheim: '1. FC Heidenheim',
  psg: 'Paris Saint-Germain', paris: 'Paris Saint-Germain', 'paris sg': 'Paris Saint-Germain', marseille: 'Olympique de Marseille', om: 'Olympique de Marseille', lyon: 'Olympique Lyonnais', ol: 'Olympique Lyonnais',
  monaco: 'AS Monaco', lens: 'RC Lens', rennes: 'Stade Rennais', brest: 'Stade Brestois', strasbourg: 'RC Strasbourg', reims: 'Stade de Reims', 'saint etienne': 'Saint-Étienne',
  inter: 'Inter', 'inter milan': 'Inter', internazionale: 'Inter', 'ac milan': 'Milan', juve: 'Juventus', napoli: 'Napoli', roma: 'Roma', 'as roma': 'Roma', lazio: 'Lazio', atalanta: 'Atalanta', verona: 'Hellas Verona',
}
/** Aliases that are also ordinary English words: only trusted next to a football cue. */
export const WEAK_ALIASES = new Set(['united', 'city', 'real', 'forest', 'om', 'ol', 'paris', 'madrid'])

export const LEAGUE_WORDS = {
  'premier league': 'PL', epl: 'PL', 'english premier league': 'PL', 'the prem': 'PL', 'prem': 'PL', england: 'PL', english: 'PL', pl: 'PL',
  'la liga': 'LL', laliga: 'LL', spain: 'LL', spanish: 'LL',
  'serie a': 'SA', italy: 'SA', italian: 'SA',
  bundesliga: 'BL', germany: 'BL', german: 'BL',
  'ligue 1': 'L1', 'ligue un': 'L1', france: 'L1', french: 'L1',
}

/** Player stat synonyms → metric key in the index. Longer phrases are matched first. */
export const PLAYER_METRICS = {
  goals: ['goals', 'goal', 'scoring', 'scorer', 'scorers', 'finishing', 'finisher', 'finishers', 'goalscorer', 'goalscorers'],
  shots: ['shots', 'shooting', 'shooters', 'shot volume', 'shoot'],
  on_target: ['shots on target', 'on target', 'shot accuracy', 'accuracy of shots'],
  shot_dist: ['shot distance', 'long range', 'long-range shots', 'from distance'],
  key_passes: ['key passes', 'key pass', 'chance creation', 'chances created', 'creators', 'creative', 'creativity', 'playmakers', 'playmaking', 'create chances'],
  assists: ['assists', 'assist', 'assisters'],
  big_chances: ['big chances', 'big chances created', 'clear chances'],
  crosses: ['crosses', 'crossing', 'crossers', 'cross'],
  passes: ['passes', 'passing volume', 'pass volume', 'most passes'],
  pass_pct: ['pass accuracy', 'passing accuracy', 'pass completion', 'pass success', 'accurate passers', 'passing'],
  long_balls: ['long balls', 'long passes', 'long passing', 'switches'],
  long_pct: ['long ball accuracy', 'long pass accuracy', 'long-ball accuracy'],
  dribbles: ['dribbles', 'dribbling', 'dribblers', 'dribbler', 'take-ons', 'take ons', 'beat players', 'beating players'],
  touches: ['touches', 'involvement', 'on the ball'],
  dispossessed: ['dispossessed', 'lose the ball', 'losing the ball', 'ball losses'],
  fouled: ['fouled', 'fouls won', 'fouls drawn', 'win fouls'],
  tackles: ['tackles', 'tackling', 'tacklers', 'tackle'],
  interceptions: ['interceptions', 'intercept', 'reading the game'],
  clearances: ['clearances', 'clearing', 'clear the ball'],
  dribbled_past: ['dribbled past', 'beaten', 'get dribbled past'],
  duel_pct: ['duels won', 'duel win', 'duels', 'win duels', 'physical', 'physicality'],
  aerials: ['aerials', 'aerial duels', 'headers', 'heading', 'in the air', 'aerial'],
  fouls: ['fouls committed', 'fouls', 'dirtiest', 'fouling'],
}

/** Team stat synonyms → team metric key (Team Lab) or a results field. */
export const TEAM_METRICS = {
  possession: ['possession', 'ball', 'keep the ball'], passes: ['passes', 'passing'], pass_pct: ['pass accuracy', 'passing accuracy'],
  long_share: ['long balls', 'direct', 'directness', 'long ball'], cross_share: ['crosses', 'crossing'], shots: ['shots', 'shooting'],
  box_share: ['shots from inside the box', 'box shots'], big_chances: ['big chances', 'clear chances', 'chances'],
  shots_against: ['shots against', 'shots conceded'], def_actions: ['defensive actions', 'pressing', 'tackles', 'interceptions'],
  aerial_pct: ['aerial', 'in the air', 'headers'], dribbles: ['dribbles', 'dribbling'],
  gf: ['goals', 'scoring', 'scored', 'goals scored', 'attack'], ga: ['goals conceded', 'conceded', 'conceding', 'defence', 'defense'], ppm: ['points', 'points per game', 'results'],
  xg: ['xg', 'expected goals'], sp: ['set pieces', 'set-pieces', 'set piece', 'corners'],
}

/** Position words → a squad family (recruitment) and a position group (player index). */
export const POSITION_WORDS = {
  midfield: { families: ['cm', 'am'], group: 'MID', label: 'midfield' }, midfielder: { families: ['cm', 'am'], group: 'MID', label: 'midfield' }, midfielders: { families: ['cm', 'am'], group: 'MID', label: 'midfield' },
  'central midfield': { families: ['cm'], group: 'MID', label: 'central midfield' }, 'defensive midfield': { families: ['cm'], group: 'MID', label: 'defensive midfield' }, 'holding midfielder': { families: ['cm'], group: 'MID', label: 'holding midfield' },
  'number 6': { families: ['cm'], group: 'MID', label: 'defensive midfield' }, 'number 8': { families: ['cm'], group: 'MID', label: 'central midfield' }, 'number 10': { families: ['am'], group: 'MID', label: 'attacking midfield' },
  'attacking midfield': { families: ['am'], group: 'MID', label: 'attacking midfield' }, 'attacking midfielder': { families: ['am'], group: 'MID', label: 'attacking midfield' }, playmaker: { families: ['am'], group: 'MID', label: 'attacking midfield' },
  defence: { families: ['cb', 'fb'], group: 'DEF', label: 'defence' }, defense: { families: ['cb', 'fb'], group: 'DEF', label: 'defence' }, defender: { families: ['cb', 'fb'], group: 'DEF', label: 'defence' }, defenders: { families: ['cb', 'fb'], group: 'DEF', label: 'defence' },
  'centre back': { families: ['cb'], group: 'DEF', label: 'centre-back' }, 'centre backs': { families: ['cb'], group: 'DEF', label: 'centre-back' }, 'center back': { families: ['cb'], group: 'DEF', label: 'centre-back' }, 'centre-back': { families: ['cb'], group: 'DEF', label: 'centre-back' }, 'centre-backs': { families: ['cb'], group: 'DEF', label: 'centre-back' }, cb: { families: ['cb'], group: 'DEF', label: 'centre-back' },
  'full back': { families: ['fb'], group: 'DEF', label: 'full-back' }, 'full-back': { families: ['fb'], group: 'DEF', label: 'full-back' }, fullback: { families: ['fb'], group: 'DEF', label: 'full-back' }, 'full-backs': { families: ['fb'], group: 'DEF', label: 'full-back' }, 'left back': { families: ['fb'], group: 'DEF', label: 'full-back' }, 'right back': { families: ['fb'], group: 'DEF', label: 'full-back' }, 'wing back': { families: ['fb'], group: 'DEF', label: 'full-back' },
  winger: { families: ['wide'], group: 'FWD', label: 'wide attack' }, wingers: { families: ['wide'], group: 'FWD', label: 'wide attack' }, wide: { families: ['wide'], group: 'FWD', label: 'wide attack' }, flank: { families: ['wide'], group: 'FWD', label: 'wide attack' },
  striker: { families: ['cf'], group: 'FWD', label: 'centre-forward' }, strikers: { families: ['cf'], group: 'FWD', label: 'centre-forward' }, 'centre forward': { families: ['cf'], group: 'FWD', label: 'centre-forward' }, 'centre-forward': { families: ['cf'], group: 'FWD', label: 'centre-forward' }, 'number 9': { families: ['cf'], group: 'FWD', label: 'centre-forward' }, 'no 9': { families: ['cf'], group: 'FWD', label: 'centre-forward' }, nine: { families: ['cf'], group: 'FWD', label: 'centre-forward' },
  forward: { families: ['cf', 'wide'], group: 'FWD', label: 'attack' }, forwards: { families: ['cf', 'wide'], group: 'FWD', label: 'attack' }, attack: { families: ['cf', 'wide'], group: 'FWD', label: 'attack' }, attacker: { families: ['cf', 'wide'], group: 'FWD', label: 'attack' }, attackers: { families: ['cf', 'wide'], group: 'FWD', label: 'attack' },
}

/** Cue words: each names a signal the intents score. Folded, matched as whole words or phrases. */
export const CUES = {
  similar: ['like', 'similar', 'similarity', 'closest', 'nearest', 'match', 'matches', 'resemble', 'resembles', 'lookalike', 'look-alike', 'equivalent', 'comparable', 'comparison', 'twin', 'clone', 'heir', 'replacement for', 'next'],
  version: ['version', 'at the same age', 'when he was', 'when she was', 'at age', 'aged', 'younger version', 'young version'],
  compare: ['compare', 'compared', 'versus', 'vs', 'v', 'against', 'better', 'difference between', 'head to head', 'or'],
  develop: ['develop', 'developed', 'development', 'improve', 'improved', 'improvement', 'progress', 'progressed', 'evolve', 'evolved', 'trajectory', 'career', 'over time', 'grown', 'growth', 'changed', 'change', 'decline', 'declined'],
  most: ['most', 'best', 'top', 'highest', 'leading', 'greatest', 'leaders', 'who has the', 'which players', 'rank', 'ranking', 'ranked', 'elite'],
  least: ['least', 'fewest', 'lowest', 'worst', 'bottom'],
  unusual: ['unusual', 'unique', 'outlier', 'outliers', 'different', 'strangest', 'weird', 'atypical', 'distinctive', 'one of a kind', 'unlike anyone'],
  value: ['market value', 'value', 'undervalued', 'underrated', 'bargain', 'bargains', 'cheap', 'worth', 'price', 'overvalued', 'overpriced', 'relative to their value', 'value for money'],
  outperform: ['outperforming', 'outperform', 'performing best relative', 'punching above', 'overperforming', 'relative to'],
  sign: ['sign', 'signing', 'signings', 'buy', 'recruit', 'target', 'targets', 'should', 'strengthen', 'need', 'needs', 'replace', 'replacement', 'upgrade', 'address', 'weakness', 'weaknesses', 'improve their', 'fix'],
  why: ['why', 'how come', 'what changed', 'explain', 'reason', 'reasons', 'what went wrong', 'what went right'],
  change: ['changed', 'change', 'between', 'decline', 'drop', 'dropped', 'collapse', 'improved', 'worse', 'better', 'struggle', 'struggled', 'struggling', 'slump', 'fell off', 'difference'],
  halves: ['start', 'started', 'start the season', 'later', 'second half', 'first half', 'end of the season', 'faded', 'fade', 'tail off', 'tailed off', 'run-in', 'collapse'],
  style: ['style', 'styles', 'play', 'plays', 'playing', 'tactics', 'tactical', 'approach', 'philosophy', 'identity', 'how do', 'how does'],
  scoring: ['scoring', 'score', 'goals', 'attack', 'attacking', 'firepower', 'free-scoring', 'scored'],
  expected: ['expected', 'xg', 'underperforming', 'overperforming', 'underperform', 'overperform', 'luck', 'lucky', 'unlucky', 'expected results', 'finishing'],
  young: ['young', 'youngster', 'youngsters', 'teenager', 'teenagers', 'teen', 'wonderkid', 'wonderkids', 'prospect', 'prospects', 'under 21', 'u21', 'under 23', 'u23', 'academy'],
  profile: ['profile', 'breakdown', 'break down', 'strengths', 'strength', 'what makes', 'tell me about', 'who is', 'statistical identity', 'analyse', 'analyze', 'analysis of', 'scouting report'],
  team: ['team', 'teams', 'side', 'sides', 'club', 'clubs', 'squad', 'squads'],
  player: ['player', 'players', 'footballer', 'footballers', 'who'],
  peak: ['peak', 'prime', 'best season', 'at their best', 'at his best', 'golden era', 'vintage', 'in their pomp'],
  followup: ['what about', 'how about', 'and', 'instead', 'now', 'same for', 'only', 'just'],
}

/** Topics the data doesn't cover, with the honest reason. Checked before anything else. */
export const UNSUPPORTED = [
  { words: ['injury', 'injuries', 'injured', 'fitness', 'medical'], reason: 'Scout Lab has no injury or fitness records. Minutes played are the closest thing: a player who missed months shows up with fewer minutes.' },
  { words: ['salary', 'salaries', 'wage', 'wages', 'paid', 'earn', 'earns', 'earnings'], reason: 'We have no wage data. We do have Transfermarkt’s estimated market values and contract end dates.' },
  { words: ['goalkeeper', 'goalkeepers', 'keeper', 'keepers', 'goalie', 'goalies', 'gk', 'saves', 'clean sheets'], reason: 'Goalkeepers aren’t covered: the stats we hold describe outfield play, not shot-stopping.' },
  { words: ['champions league', 'europa league', 'conference league', 'world cup', 'euros', 'international', 'national team', 'copa', 'fa cup', 'cup final', 'carabao', 'copa del rey', 'dfb pokal'], reason: 'Scout Lab covers league matches only: the Premier League since 2015/16 and La Liga, Serie A, the Bundesliga and Ligue 1 since 2020/21. Cup and international matches aren’t in the data.' },
  { words: ['women', "women's", 'wsl', 'nwsl', 'liga f'], reason: 'Scout Lab covers men’s top-five leagues only.' },
  { words: ['championship', 'mls', 'eredivisie', 'primeira liga', 'liga portugal', 'saudi', 'brasileirao', 'scottish', 'spl', 'league one', 'league two', 'segunda', 'serie b', '2. bundesliga', 'ligue 2'], reason: 'Only the top five European leagues are in the data, so players and clubs elsewhere can’t be analysed.' },
  { words: ['will win', 'predict', 'prediction', 'who will', 'odds', 'bet', 'betting', 'next season will', 'going to win', 'forecast'], reason: 'Scout Lab describes what happened; it doesn’t forecast results. It can show which teams’ underlying numbers were strongest, which is the closest honest answer.' },
  { words: ['rumour', 'rumours', 'rumor', 'rumors', 'linked with', 'transfer news'], reason: 'We don’t track rumours, only completed moves from Transfermarkt.' },
  { words: ['pass network', 'passing network', 'heat map of the team', 'pressing intensity', 'ppda', 'sprint', 'sprints', 'distance covered', 'speed', 'fastest'], reason: 'Our data has match events and season totals, but not tracking data (speed, distance run) or pass-by-pass sequences, so passing networks and pressing intensity can’t be drawn honestly.' },
]

/** Words that must never be read as a player's name even though some footballer has it. */
export const NOT_NAMES = new Set([
  'who', 'what', 'which', 'when', 'why', 'how', 'the', 'and', 'for', 'with', 'from', 'like', 'most', 'best', 'top', 'more', 'less', 'least', 'last', 'this', 'that', 'season', 'seasons',
  'player', 'players', 'team', 'teams', 'club', 'clubs', 'goals', 'goal', 'young', 'old', 'played', 'plays', 'play', 'playing', 'style', 'styles', 'value', 'market', 'league', 'premier',
  'liga', 'serie', 'bundesliga', 'ligue', 'show', 'tell', 'about', 'compare', 'between', 'their', 'his', 'her', 'they', 'them', 'were', 'was', 'are', 'is', 'has', 'have', 'had', 'did',
  'does', 'do', 'been', 'being', 'into', 'than', 'then', 'only', 'just', 'also', 'same', 'statistical', 'statistically', 'stats', 'stat', 'closest', 'match', 'similar', 'version',
  'start', 'started', 'well', 'later', 'struggle', 'struggled', 'should', 'sign', 'signing', 'improve', 'improved', 'midfield', 'defence', 'attack', 'unusual', 'performing', 'relative',
  'estimated', 'expected', 'results', 'number', 'traditional', 'scoring', 'many', 'without', 'peak', 'prime', 'year', 'years', 'age', 'aged', 'under', 'over', 'per', 'game', 'games',
  'minutes', 'per90', 'manager', 'coach', 'city', 'united', 'real', 'big', 'chance', 'chances', 'passes', 'pass', 'shots', 'dribbles', 'tackles', 'any', 'all', 'one', 'two', 'three',
  'first', 'second', 'half', 'end', 'next', 'new', 'good', 'great', 'world', 'class', 'europe', 'european', 'top-five', 'five', 'four', 'big', 'can', 'could', 'would', 'will', 'right',
  'left', 'back', 'centre', 'center', 'forward', 'wing', 'winger', 'striker', 'keeper', 'fast', 'strong', 'quick', 'rate', 'ratio', 'outperforming', 'underperforming', 'way', 'kind', 'type',
  'role', 'roles', 'lookalike', 'pace', 'form', 'run', 'week', 'weeks', 'month', 'today', 'now', 'ever', 'all-time', 'history', 'since', 'before', 'after', 'during', 'between', 'near',
  'similar', 'alike', 'mirror', 'version', 'versions', 'replacement', 'replacements', 'cheap', 'cheaper', 'price', 'transfer', 'transfers', 'free', 'contract', 'deal', 'set', 'pieces',
  'new', 'old', 'lost', 'losing', 'won', 'winning', 'win', 'draw', 'title', 'champions', 'relegation', 'relegated', 'promoted', 'xg', 'luck', 'lucky', 'unlucky', 'possession',
])

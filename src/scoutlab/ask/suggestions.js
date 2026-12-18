// Suggested questions, grouped, and the Ask page's address.

export const SUGGESTIONS = [
  { group: 'Players', items: ['Who was Neymar’s closest statistical match in 2025/26?', 'Who played most like Salah at 23?', 'Compare Saka and Salah', 'How has Florian Wirtz developed?', 'Who is the most unusual player in the Premier League?'] },
  { group: 'Teams', items: ['Which teams have the most unusual playing styles?', 'Why has Manchester City’s performance changed between 2024/25 and 2025/26?', 'How are Barcelona scoring so many goals without a traditional number 9?', 'Which teams play most like peak Barcelona?', 'Which teams are statistically underperforming their expected results?'] },
  { group: 'Recruitment', items: ['Who should Manchester United sign to improve their midfield?', 'Which players are performing best relative to their estimated market value?', 'Which young players have improved the most?', 'Most key passes in the Premier League 2025/26'] },
]

export const askPath = (q, after) => `/scout-lab/ask?q=${encodeURIComponent(q)}${after ? `&after=${encodeURIComponent(after)}` : ''}`

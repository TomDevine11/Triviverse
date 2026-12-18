// Recruitment and market report builders, over the Recruitment Lab's data and functions
// (market model, squad findings, replacement ranking). The same code the Recruitment Lab
// pages run, so a report and a tool can never disagree.

import { playerPath, ordinal } from '../lab'
import { contractText, euro, marketView, replacePath, replacements, squadPath } from '../recruit'
import { LEAGUE_LEGEND, LEAGUE_SHORT, POS_WORD, SOURCE, block, list, plural, short } from './common'

const NOUN = { cb: ['centre-back', 'centre-backs'], fb: ['full-back', 'full-backs'], cm: ['central midfielder', 'central midfielders'], am: ['attacking midfielder', 'attacking midfielders'], wide: ['wide attacker', 'wide attackers'], cf: ['centre-forward', 'centre-forwards'] }
const gapText = r => r >= 10 ? '10×+' : `${r.toFixed(1)}×`

export async function marketReport(p, { recruit }) {
  const all = marketView(recruit)
  const list0 = all.filter(m => m.row.info?.value != null && (!p.leagues?.length || p.leagues.includes(m.row.league)) && (!p.group || m.row.pos === p.group)
    && (p.maxAge == null || (m.row.info.ageNow ?? 99) <= p.maxAge) && (p.budget == null || m.row.info.value <= p.budget) && (p.allValues || m.row.info.value >= 1e6))
  if (!list0.length) return { empty: 'No players with an estimated market value fit those filters.' }
  const over = p.overvalued
  const ranked = list0.slice().sort((a, b) => over ? b.ratio - a.ratio : a.ratio - b.ratio)
  const top = ranked.slice(0, 15)
  const m0 = top[0]
  const model = recruit.model
  const typ = m => euro(m.typical)
  const scope = [p.leagues?.length ? list(p.leagues.map(l => LEAGUE_SHORT[l])) : 'all five leagues', p.group ? POS_WORD[p.group] : null, p.maxAge != null ? `aged ${p.maxAge} or under` : null, p.budget != null ? `valued at ${euro(p.budget)} or less` : null].filter(Boolean).join(', ')
  return {
    eyebrow: 'Market',
    headline: over ? `${m0.row.name}’s market value is furthest above what his output usually costs` : `${m0.row.name} is producing the most relative to his estimated market value`,
    dek: `${m0.row.name} (${m0.row.info.clubName ?? m0.row.club}) is valued at ${euro(m0.row.info.value)}. Players with similar numbers, age, contract, role and league are typically valued around ${typ(m0)}: ${gapText(over ? m0.ratio : 1 / m0.ratio)} ${over ? 'above' : 'below'}. ${plural(list0.length, 'current player')} compared (${scope}).`,
    assumptions: [p.allValues ? null : 'Players valued under €1m are left out by default: their estimates are the least reliable and often out of date. Switch “Values” to include them.', '“Performing relative to market value” means: estimated market value against what our model says similar output usually costs. It is not a price, and the gap is not proof of a bargain.', `Market values are Transfermarkt estimates as of ${recruit.valueDate}.`].filter(Boolean),
    confidence: { level: 'low', text: `The model explains about ${Math.round((model.r2cv ?? 0.74) * 100)}% of the variation in (log) values, with a typical error of about ${Math.round((Math.exp(model.rmse) - 1) * 100)}% either way. Big gaps often mean a stale estimate, an injury, or a contract situation the data can’t see.` },
    blocks: [
      block.stats([{ label: over ? 'Most above' : 'Most below', value: short(m0.row), note: `${gapText(over ? m0.ratio : 1 / m0.ratio)} ${over ? 'above' : 'below'} typical` }, { label: 'Estimated value', value: euro(m0.row.info.value) }, { label: 'Typical for output', value: typ(m0) }, { label: 'Model fit (R², cross-validated)', value: (model.r2cv ?? 0.74).toFixed(2), note: `${model.n.toLocaleString('en-GB')} players` }]),
      block.findings(top.slice(0, 5).map(m => `${m.row.name} (${m.row.info.ageNow}, ${m.row.info.clubName ?? m.row.club}): valued ${euro(m.row.info.value)}, typical ${typ(m)}${m.row.info.contract ? `, contract to ${contractText(m.row.info.contract)}` : ''}.`)),
      block.figure({ type: 'ranked', items: top.map(m => ({ id: m.row.id, label: m.row.name, sub: `${m.row.info.clubName ?? m.row.club} · ${m.row.info.ageNow ?? '?'} · ${euro(m.row.info.value)}`, value: Math.min(10, over ? m.ratio : 1 / m.ratio), display: gapText(over ? m.ratio : 1 / m.ratio), href: playerPath(m.row, m.row.skey), extra: [['Estimated value', euro(m.row.info.value)], ['Typical for output', typ(m)], ['Season judged', m.row.season]] })), fmt: 'x1' }, {
        eyebrow: 'Ranked', title: over ? 'Estimated value ÷ typical value for the output' : 'Typical value for the output ÷ estimated value', subtitle: `${scope}. Capped at 10× for display.`,
        explain: { measure: 'Recruitment Lab’s market model: a regression of log market value on performance in role, minutes share, age, contract, team strength, league and role.', reading: 'A bar of 3× means similar players are usually valued three times as much.', limits: 'Gaps above about 3× usually reflect information outside the data (injury, contract, a value not yet updated).' },
      }),
      block.figure({ type: 'scatter', points: list0.map(m => ({ id: m.row.id, x: Math.log10(m.row.info.value), y: Math.log10(m.typical), name: m.row.name, short: short(m.row), sub: `${m.row.info.clubName ?? m.row.club} · ${m.row.info.ageNow ?? '?'}`, group: m.row.league })), xLabel: 'Estimated market value', yLabel: 'Typical value for this output', fx: 'euroLog', fy: 'euroLog', diagonal: true, named: top.slice(0, 6).map(m => m.row.id), marked: top.map(m => m.row.id) }, {
        eyebrow: 'Every player', title: 'Value against what the output usually costs', legend: LEAGUE_LEGEND, subtitle: 'Log scales. On the dashed line the two agree; far above it, the player is valued below his output.',
        explain: { measure: 'Each dot is a current player: Transfermarkt value (across) against the model’s typical value for his numbers and situation (up).', limits: 'The model can’t see injuries, wages, agents or reputation.' },
      }),
    ],
    method: ['Recruitment Lab fits the market model in the data pipeline, with 5-fold cross-validation; this report reads its predictions.'],
    limits: ['Estimates, not prices.', 'One value snapshot; no value history.'],
    related: [`Who was ${m0.row.name}’s closest statistical match?`, 'Which young players have improved the most?', 'Who should Manchester United sign to improve their midfield?'],
    links: [{ label: 'Open the market tool', to: '/scout-lab/recruitment/market' }],
    controls: [
      { key: 'leagues', label: 'League', value: p.leagues?.[0] ?? '', options: [{ value: '', label: 'All five' }, ...Object.entries(LEAGUE_SHORT).map(([value, label]) => ({ value, label }))] },
      { key: 'group', label: 'Position', value: p.group ?? '', options: [{ value: '', label: 'Any' }, { value: 'DEF', label: 'Defenders' }, { value: 'MID', label: 'Midfielders' }, { value: 'FWD', label: 'Forwards' }] },
      { key: 'allValues', label: 'Values', value: p.allValues ? '1' : '', options: [{ value: '', label: '€1m and over' }, { value: '1', label: 'Include all' }] },
      { key: 'maxAge', label: 'Age up to', value: p.maxAge != null ? String(p.maxAge) : '', options: [{ value: '', label: 'Any' }, ...[21, 23, 25, 28].map(a => ({ value: String(a), label: String(a) }))] },
    ],
    source: SOURCE,
  }
}

/** Who should a club sign? Squad findings for the position, then the replacement ranking aimed above the first choice. */
export async function signReport(p, { recruit, teams, loaders }) {
  const club = teams.rows.find(t => t.tid === p.tid && t.current) || teams.rows.filter(t => t.tid === p.tid).at(-1)
  if (!club) return null
  const squad = await loaders.squad(p.tid)
  if (!squad) return { empty: `We don’t have a current squad list for ${club.name}, so we can’t say where it is thin.` }
  const rows = recruit.rows
  const fam = Object.fromEntries(recruit.families.map(f => [f.key, f.label]))
  const assumptions = []
  const findingsFor = f => squad.findings.filter(x => x.family === f || (x.row != null && rows[x.row] && famOfRow(squad, x.row) === f))
  let families = p.families?.length ? p.families : null
  if (!families) {
    const counts = recruit.families.map(f => ({ f: f.key, n: findingsFor(f.key).length })).sort((a, b) => b.n - a.n)
    families = [counts[0].f]
    assumptions.push(`No position named: chose ${fam[families[0]].toLowerCase()}, where the squad audit flags the most issues (${counts[0].n}).`)
  }
  // Within a broad area (midfield = central + attacking), aim at the weaker first choice.
  const firsts = families.map(f => {
    const m = squad.members.filter(x => x.family === f && x.row != null).sort((a, b) => b.curMin - a.curMin || rows[b.row].min - rows[a.row].min)[0]
    return m ? { f, row: rows[m.row] } : null
  }).filter(Boolean)
  if (!firsts.length) return { empty: `${club.name}’s current squad has no ${families.map(f => NOUN[f][1]).join(' or ')} with a recent 600-minute season, so there is no first choice to build from.` }
  const pick = firsts.sort((a, b) => (a.row.perf ?? 50) - (b.row.perf ?? 50))[0]
  if (!(p.maxAge != null && p.maxAge <= 23)) assumptions.push('Age is scored for the 24-to-28 band, the usual window for a first-team signing; older and younger players lose points but stay eligible.')
  if (families.length > 1) assumptions.push(`${p.areaLabel ? `“${p.areaLabel}” covers ${list(families.map(f => fam[f].toLowerCase()))}` : 'Several positions match'}; we targeted ${fam[pick.f].toLowerCase()}, where the first choice (${pick.row.name}) has the lower performance-in-role score.`)
  const target = pick.row
  const { list: all, role } = replacements(recruit, teams, target, { dest: p.tid, stage: p.maxAge != null && p.maxAge <= 23 ? 'young' : 'peak', budget: p.budget ?? null, ageMax: p.maxAge ?? null })
  const better = target.perf != null ? all.filter(c => c.perf != null && c.perf >= target.perf + 5) : all
  const pool = better.length >= 5 ? better : all
  if (better.length < 5) assumptions.push(`Fewer than five candidates clearly outperform ${target.name} in his role, so the list includes those of similar level.`)
  const top = pool.slice(0, 10)
  if (!top.length) return { empty: 'No candidates fit those filters.' }
  const fText = squad.findings.filter(x => x.family === pick.f || (x.row != null && famOfRow(squad, x.row) === pick.f)).map(x => findingText(x, rows, recruit, club, squad)).filter(Boolean)
  const scope = `current top-five squad players whose recent season fits the ${role.label.toLowerCase()} role${p.budget ? `, valued at ${euro(p.budget)} or less` : ''}${p.maxAge != null ? `, aged ${p.maxAge} or under` : ''}`
  return {
    eyebrow: 'Recruitment',
    headline: `${top[0].row.name} heads the ${fam[pick.f].toLowerCase()} options for ${club.name}`,
    dek: `${club.name}’s first choice among the ${NOUN[pick.f][1]} is ${target.name}, ${target.perf != null ? `${ordinal(target.perf)} percentile` : 'unscored'} on the ${role.label.toLowerCase()} role’s key numbers. We ranked ${plural(pool.length, 'candidate')} on role fit, performance, age, value and how alike their team plays to ${club.name}.`,
    assumptions,
    confidence: { level: 'medium', text: 'A shortlist from season statistics and estimated values. Fees, wages, availability, character and injuries aren’t in the data: treat it as a place to start scouting.' },
    blocks: [
      block.stats([{ label: 'First choice now', value: short(target), note: target.perf != null ? `${ordinal(target.perf)} pct in role` : 'no score' }, { label: 'Top candidate', value: short(top[0].row), note: `${Math.round(top[0].overall)} / 100` }, { label: 'Candidates', value: pool.length, note: better.length >= 5 ? 'clearly better in role' : 'similar or better' }, { label: 'Squad issues here', value: fText.length }]),
      block.findings([...(fText.length ? fText.slice(0, 3) : [`The squad audit flags no specific issue among ${club.name}’s ${NOUN[pick.f][1]}; the shortlist aims above the current first choice, ${target.name}.`]), `Top three: ${list(top.slice(0, 3).map(c => `${c.row.name} (${c.info.clubName ?? c.row.club}, ${c.info.ageNow}, ${euro(c.info.value)})`))}.`], 'What the data says'),
      block.figure({ type: 'ranked', items: top.map(c => ({ id: c.row.id, label: c.row.name, sub: `${c.info.clubName ?? c.row.club} · ${c.info.ageNow ?? '?'} · ${euro(c.info.value)}`, value: c.overall, display: String(Math.round(c.overall)), href: playerPath(c.row, c.row.skey),
        extra: [['Role and style', c.role == null ? 'n/a' : Math.round(c.role)], ['Performance', c.perf == null ? 'n/a' : Math.round(c.perf)], ['Age fit', c.age == null ? 'n/a' : Math.round(c.age)], ['Affordability', c.value == null ? 'n/a' : Math.round(c.value)], ['Team context', c.context == null ? 'n/a' : Math.round(c.context)]] })), fmt: 'n0', max: 100 }, {
        eyebrow: 'Shortlist', title: `Ranked options: ${role.label.toLowerCase()}`, subtitle: scope,
        explain: { measure: 'Recruitment Lab’s replacement score: a weighted average of role and style fit (3), performance in role (3), age (1), affordability (2) and team context (1). Missing parts drop out, never count as zero.', limits: 'Value is an estimate, not a fee.' },
      }),
      block.figure({ type: 'scatter', points: pool.slice(0, 60).filter(c => c.info.value).map(c => ({ id: c.row.id, x: Math.log10(c.info.value), y: c.perf ?? 0, name: c.row.name, short: short(c.row), sub: `${c.info.clubName ?? c.row.club} · ${c.info.ageNow}` })).concat(target.info?.value && target.perf != null ? [{ id: target.id, x: Math.log10(target.info.value), y: target.perf, name: `${target.name} (current)`, short: `${short(target)} (now)`, sub: club.name, subject: true }] : []),
        xLabel: 'Estimated market value', yLabel: 'Performance in role (percentile)', fx: 'euroLog', fy: 'n0', named: [...top.slice(0, 5).map(c => c.row.id), target.id], marked: top.map(c => c.row.id), refY: target.perf ?? null }, {
        eyebrow: 'Quality against cost', title: 'Performance in role against estimated value', subtitle: `The 60 best-ranked candidates. Dashed line: ${target.name}’s current level.`,
        explain: { measure: 'Performance in role: mean percentile on the role’s key metrics among its regulars. Value: Transfermarkt estimate.', reading: 'Upper left is better and cheaper.' },
      }),
      block.table({ title: 'The shortlist in detail', columns: [{ key: 'name', label: 'Player', link: 'href', subKey: 'sub' }, { key: 'value', label: 'Value', align: 'right' }, { key: 'perf', label: 'Perf.', align: 'right' }, { key: 'contract', label: 'Contract', align: 'right' }],
        rows: top.map(c => ({ id: c.row.id, name: c.row.name, sub: `${c.info.clubName ?? c.row.club} · ${c.info.ageNow} · ${c.row.season}`, value: euro(c.info.value), perf: c.perf == null ? '–' : Math.round(c.perf), contract: contractText(c.info.contract), href: playerPath(c.row, c.row.skey) })) }),
    ],
    method: ['Squad findings come from the Recruitment Lab audit; candidates from its replacement ranking with this club as the destination.'],
    limits: ['Goalkeepers aren’t covered.', 'Only players in top-five squads are candidates.'],
    related: [`Why has ${club.name}’s performance changed since last season?`, `How do ${club.name} play?`, `Who was ${top[0].row.name}’s closest statistical match?`],
    links: [{ label: `Full squad audit for ${club.name}`, to: squadPath(p.tid) }, { label: `Tune the search (replacements for ${short(target)})`, to: replacePath(target.id, { dest: p.tid }) }],
    controls: [{ key: 'families', label: 'Position', value: pick.f, options: recruit.families.map(f => ({ value: f.key, label: f.label })) }, { key: 'budget', label: 'Budget', value: p.budget ? String(p.budget) : '', options: [{ value: '', label: 'Any' }, ...[10e6, 20e6, 35e6, 50e6, 80e6].map(b => ({ value: String(b), label: `Up to ${euro(b)}` }))] }],
    source: SOURCE,
  }
}

const famOfRow = (squad, row) => squad.members.find(m => m.row === row)?.family ?? null

function findingText(f, rows, recruit, club) {
  const n = i => rows[i]?.name
  switch (f.type) {
    case 'depth': return `Only ${f.have} ${NOUN[f.family][f.have === 1 ? 0 : 1]} with a 600-minute league season recently; a typical top-five squad has ${f.median}.`
    case 'individual': return `${n(f.row)}, first choice, ranks ${ordinal(f.perf)} percentile among ${recruit.roles[rows[f.row].role]?.label.toLowerCase()}s on the role’s key numbers.`
    case 'dropoff': return `Behind ${n(f.row)}, the best alternative (${n(f.alt)}) is ${Math.round(f.gap)} points lower on performance in role.`
    case 'style': return `${club.name} ${f.words}, but ${n(f.row)} ranks ${ordinal(f.pct)} for ${f.metric.replace('_', ' ')} in his role: a possible style mismatch.`
    case 'reliance': return `${n(f.row)} ${f.key === 'goals' ? 'scored' : 'set up'} ${Math.round(f.share * 100)}% of the club’s league ${f.key} last season.`
    default: return null
  }
}

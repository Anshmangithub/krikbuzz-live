import type { FastifyInstance } from 'fastify'
import { config } from './config.js'
import { pool } from './db.js'
import { bus } from './events.js'
import { complete, groundedNames, isGrounded, llmEnabled, parseJson } from './llm.js'
import { matches } from './match.js'
import { KINGS, STRIKERS } from './teams.js'

const PLAYERS = [...STRIKERS.players, ...KINGS.players]

const SYSTEM = `You write a short cricket innings summary. Use ONLY the FACTS JSON: every number and player name must appear in FACTS; add no outside knowledge. Reply with JSON only: {"summary": string (max 2 sentences), "highlights": [string, string, string]} with exactly three distinct highlights.`

function factsFor(matchId: string, innings: number) {
  const card = matches.inningsCard(matchId, innings)
  if (!card) return null
  const balls = matches.inningsBalls(matchId, innings)
  const top = [...card.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
  const best = [...card.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
  const first = innings % 2 === 0 ? matches.inningsCard(matchId, innings - 1) : null
  let result: string | null = null
  if (first && card.target !== null) {
    if (card.runs >= card.target) result = `${card.battingTeam} won by ${10 - card.wickets} wickets`
    else if (card.runs === card.target - 1) result = 'the match was tied'
    else result = `${first.battingTeam} won by ${card.target - 1 - card.runs} runs`
  }
  return {
    team: card.battingTeam,
    runs: card.runs,
    wickets: card.wickets,
    overs: card.overs,
    runRate: card.runRate,
    extras: card.extras,
    fours: balls.filter(b => b.runs === 4).length,
    sixes: balls.filter(b => b.runs === 6).length,
    topBatter: top ? { name: top.name, runs: top.runs, balls: top.balls } : null,
    bestBowler: best ? { name: best.name, wickets: best.wickets, runs: best.runs, overs: best.overs } : null,
    target: card.target,
    result
  }
}

type Facts = NonNullable<ReturnType<typeof factsFor>>

export function templateSummary(f: Facts) {
  const summary =
    `${f.team} finished on ${f.runs}/${f.wickets} in ${f.overs} overs at a run rate of ${f.runRate}.` +
    (f.result ? ` Result: ${f.result}.` : '')
  const highlights = [
    f.topBatter ? `${f.topBatter.name} top-scored with ${f.topBatter.runs} off ${f.topBatter.balls} balls.` : 'No batter reached a notable score.',
    f.bestBowler ? `${f.bestBowler.name} returned ${f.bestBowler.wickets}/${f.bestBowler.runs} in ${f.bestBowler.overs} overs.` : 'No bowling highlights.',
    `${f.fours} fours and ${f.sixes} sixes were hit, with ${f.extras} extra${f.extras === 1 ? '' : 's'} conceded.`
  ]
  return { summary, highlights }
}

export async function summarize(matchId: string, innings: number) {
  const facts = factsFor(matchId, innings)
  if (!facts) return
  let out = templateSummary(facts)
  if (llmEnabled()) {
    const payload = JSON.stringify(facts)
    const llm = parseJson<{ summary: string; highlights: string[] }>(
      await complete({ system: SYSTEM, prompt: `FACTS:\n${payload}`, json: true, maxTokens: 300, timeoutMs: 8000, reserve: 60, models: [config.groqModel, config.groqFastModel] })
    )
    const texts = llm ? [llm.summary, ...(llm.highlights ?? [])] : []
    if (
      llm &&
      typeof llm.summary === 'string' &&
      Array.isArray(llm.highlights) &&
      llm.highlights.length === 3 &&
      texts.every(t => typeof t === 'string' && isGrounded(t, payload) && groundedNames(t, PLAYERS))
    ) {
      out = { summary: llm.summary, highlights: llm.highlights }
    }
  }
  await pool.query(
    `insert into summaries (match_id, innings, summary, highlights) values ($1, $2, $3, $4)
     on conflict (match_id, innings) do nothing`,
    [matchId, innings, out.summary, JSON.stringify(out.highlights)]
  )
  bus.emit('summary', { matchId, innings, ...out })
}

export function registerSummaries() {
  bus.on('inningsEnd', e => {
    summarize(e.matchId, e.innings).catch(err => console.error('summary failed', err))
  })
}

export async function summaryRoutes(app: FastifyInstance) {
  app.get('/api/matches/:id/summaries', async req => {
    const { id } = req.params as { id: string }
    matches.info(id)
    const { rows } = await pool.query(
      `select innings, summary, highlights from summaries where match_id = $1 order by innings desc limit 4`,
      [id]
    )
    return { summaries: rows.reverse() }
  })
}

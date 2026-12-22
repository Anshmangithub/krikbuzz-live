import { pool } from './db.js'
import { bus, type PlannedBall } from './events.js'
import { advance, deliver, restore, startInnings, type InningsState, type Rng } from './engine.js'
import { buildInnings, type InningsCard } from './scorecard.js'
import { KINGS, STRIKERS } from './teams.js'
import type { Ball, Delivery, MatchInfo, Score, Team } from './types.js'

const WINDOW = 3000
const COLUMNS =
  'match_id, seq, innings, over, ball, legal, batter, bowler, runs, extras, extra_type, wicket, wicket_kind, out_player, commentary, total_runs, total_wickets, total_balls, target, created_at'

interface Live {
  info: MatchInfo
  batting: [Team, Team]
  balls: Ball[]
  byInnings: Map<number, Ball[]>
  seq: number
  state: InningsState | null
  plan: Step[]
  chain: Promise<void>
}

interface Step extends PlannedBall {
  next: InningsState
}

function rowToBall(r: any): Ball {
  return {
    matchId: r.match_id,
    seq: r.seq,
    innings: r.innings,
    over: r.over,
    ball: r.ball,
    legal: r.legal,
    batter: r.batter,
    bowler: r.bowler,
    runs: r.runs,
    extras: r.extras,
    extraType: r.extra_type,
    wicket: r.wicket,
    wicketKind: r.wicket_kind,
    outPlayer: r.out_player,
    commentary: r.commentary,
    score: { runs: r.total_runs, wickets: r.total_wickets, legalBalls: r.total_balls, target: r.target },
    createdAt: new Date(r.created_at).toISOString()
  }
}

class MatchService {
  private live = new Map<string, Live>()

  async init() {
    await pool.query(
      `insert into matches (id, team_a, team_b, overs) values ('demo', $1, $2, 5)
       on conflict (id) do nothing`,
      [STRIKERS.name, KINGS.name]
    )
    this.live.clear()
    const { rows } = await pool.query('select * from matches')
    for (const m of rows) {
      const info: MatchInfo = {
        id: m.id,
        teamA: m.team_a,
        teamB: m.team_b,
        overs: m.overs,
        status: m.status
      }
      const tail = await pool.query(
        `select ${COLUMNS} from (select * from balls where match_id = $1 order by seq desc limit $2) t order by seq`,
        [m.id, WINDOW]
      )
      const max = await pool.query('select coalesce(max(seq), 0) as seq from balls where match_id = $1', [m.id])
      const live: Live = {
        info,
        batting: [STRIKERS, KINGS],
        balls: [],
        byInnings: new Map(),
        seq: max.rows[0].seq,
        state: null,
        plan: [],
        chain: Promise.resolve()
      }
      for (const row of tail.rows) this.index(live, rowToBall(row))
      this.rebuildState(live)
      this.live.set(m.id, live)
    }
  }

  private index(live: Live, ball: Ball) {
    live.balls.push(ball)
    if (live.balls.length > WINDOW) live.balls.shift()
    const list = live.byInnings.get(ball.innings)
    if (list) list.push(ball)
    else {
      live.byInnings.set(ball.innings, [ball])
      live.byInnings.delete(ball.innings - 4)
    }
  }

  private rebuildState(live: Live) {
    const last = live.balls.at(-1)
    if (!last) return
    const prev = live.byInnings.get(last.innings - 1)
    const prevRuns = prev ? prev.reduce((s, b) => s + b.runs + b.extras, 0) : null
    live.state = restore(live.byInnings.get(last.innings)!, live.info.overs, prevRuns)
  }

  private need(id: string) {
    const live = this.live.get(id)
    if (!live) throw Object.assign(new Error('match not found'), { statusCode: 404 })
    return live
  }

  has(id: string) {
    return this.live.has(id)
  }

  list() {
    return [...this.live.values()].map(l => this.summary(l))
  }

  info(id: string) {
    return this.need(id).info
  }

  private makePlan(live: Live, state: InningsState, rng: Rng): Step[] {
    const batting = live.batting[state.innings % 2 === 1 ? 0 : 1]
    const bowling = live.batting[state.innings % 2 === 1 ? 1 : 0]
    const base = live.byInnings.get(state.innings)?.length ?? 0
    const steps: Step[] = []
    let s = state
    while (!s.done && steps.length < 150) {
      const d = deliver(s, batting, bowling, rng)
      const next = advance(s, d, live.info.overs)
      const score = { runs: next.runs, wickets: next.wickets, legalBalls: next.legalBalls, target: next.target }
      steps.push({ ordinal: base + steps.length, d, score, next })
      s = next
    }
    return steps
  }

  bowl(id: string, rng: Rng = Math.random): Ball {
    const live = this.need(id)
    let state = live.state
    if (!state || state.done) {
      const innings = (state?.innings ?? 0) + 1
      state = startInnings(innings, innings % 2 === 0 ? state!.runs + 1 : null)
      live.plan = []
    }
    if (!live.plan.length) {
      live.plan = this.makePlan(live, state, rng)
      bus.emit('plan', {
        matchId: id,
        innings: state.innings,
        steps: live.plan.map(({ ordinal, d, score }) => ({ ordinal, d, score }))
      })
    }
    const step = live.plan.shift()!
    const d = step.d
    const last = live.balls.at(-1)
    if (!last || last.innings !== d.innings || last.over !== d.over) {
      bus.emit('overStart', { matchId: id, innings: d.innings, over: d.over })
    }
    const ball = this.append(live, d, step.score)
    live.state = step.next
    if (step.next.over !== state.over || step.next.done) {
      bus.emit('overEnd', { matchId: id, innings: d.innings, over: d.over })
    }
    if (step.next.done) bus.emit('inningsEnd', { matchId: id, innings: d.innings })
    return ball
  }

  ordinalOf(ball: Ball) {
    const list = this.live.get(ball.matchId)?.byInnings.get(ball.innings)
    return list ? list.findLastIndex(b => b.seq === ball.seq) : -1
  }

  ballAt(id: string, innings: number, ordinal: number) {
    return this.live.get(id)?.byInnings.get(innings)?.[ordinal]
  }

  private append(live: Live, d: Delivery, score: Score): Ball {
    const ball: Ball = {
      ...d,
      matchId: live.info.id,
      seq: ++live.seq,
      commentary: null,
      score,
      createdAt: new Date().toISOString()
    }
    this.index(live, ball)
    live.chain = live.chain
      .then(() =>
        pool.query(
          `insert into balls (${COLUMNS}) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
          [
            ball.matchId, ball.seq, ball.innings, ball.over, ball.ball, ball.legal, ball.batter,
            ball.bowler, ball.runs, ball.extras, ball.extraType, ball.wicket, ball.wicketKind,
            ball.outPlayer, ball.commentary, score.runs, score.wickets, score.legalBalls, score.target,
            ball.createdAt
          ]
        )
      )
      .then(() => undefined)
      .catch(err => console.error('ball persist failed', err))
    bus.emit('ball', ball)
    return ball
  }

  async flush(id: string) {
    await this.need(id).chain
  }

  async ballsSince(id: string, since: number): Promise<Ball[]> {
    const live = this.need(id)
    if (since >= live.seq) return []
    const first = live.balls[0]
    if (first && since + 1 >= first.seq) return live.balls.slice(since + 1 - first.seq)
    const { rows } = await pool.query(
      `select ${COLUMNS} from balls where match_id = $1 and seq > $2 order by seq`,
      [id, since]
    )
    return rows.map(rowToBall)
  }

  lastSeq(id: string) {
    return this.need(id).seq
  }

  applyCommentary(id: string, seq: number, text: string) {
    const live = this.live.get(id)
    const first = live?.balls[0]
    const ball = first ? live!.balls[seq - first.seq] : undefined
    if (ball && ball.seq === seq) ball.commentary = text
  }

  ingest(ball: Ball) {
    const live = this.live.get(ball.matchId)
    if (!live || ball.seq <= live.seq) return
    live.seq = ball.seq
    this.index(live, ball)
    this.rebuildState(live)
  }

  setCommentary(id: string, seq: number, text: string) {
    this.need(id)
    this.applyCommentary(id, seq, text)
    pool
      .query('update balls set commentary = $3 where match_id = $1 and seq = $2', [id, seq, text])
      .catch(err => console.error('commentary persist failed', err))
    bus.emit('commentary', { matchId: id, seq, text })
  }

  inningsBalls(id: string, innings: number): Ball[] {
    return this.need(id).byInnings.get(innings) ?? []
  }

  overRuns(id: string, innings: number, over: number) {
    return this.inningsBalls(id, innings)
      .filter(b => b.over === over)
      .reduce((s, b) => s + b.runs + b.extras, 0)
  }

  position(id: string) {
    const live = this.need(id)
    const s = live.state
    if (!s) return { innings: 1, over: 0, legalInOver: 0, started: false, done: false }
    const last = live.balls.at(-1)!
    const started = last.innings === s.innings && last.over === s.over
    return { innings: s.innings, over: s.over, legalInOver: s.legalInOver, started, done: s.done }
  }

  private card(live: Live, innings: number): InningsCard | null {
    const balls = live.byInnings.get(innings)
    if (!balls) return null
    const team = live.batting[innings % 2 === 1 ? 0 : 1].name
    const first = live.byInnings.get(innings - 1)
    const target =
      innings % 2 === 0 && first ? first.reduce((s, b) => s + b.runs + b.extras, 0) + 1 : null
    return buildInnings(balls, innings, team, live.info.overs, target)
  }

  scorecard(id: string): InningsCard[] {
    const live = this.need(id)
    const latest = live.balls.at(-1)?.innings
    if (!latest) return []
    const game = Math.ceil(latest / 2)
    return [game * 2 - 1, game * 2]
      .map(n => this.card(live, n))
      .filter((c): c is InningsCard => c !== null)
  }

  inningsCard(id: string, innings: number) {
    return this.card(this.need(id), innings)
  }

  private summary(live: Live) {
    const cards = this.scorecard(live.info.id)
    const cur = cards.at(-1)
    return {
      ...live.info,
      lastSeq: live.seq,
      score: cur
        ? { innings: cur.innings, battingTeam: cur.battingTeam, runs: cur.runs, wickets: cur.wickets, overs: cur.overs }
        : null
    }
  }

  snapshot(id: string) {
    const live = this.need(id)
    return {
      match: this.summary(live),
      scorecard: this.scorecard(id),
      position: this.position(id),
      lastSeq: live.seq
    }
  }
}

export const matches = new MatchService()

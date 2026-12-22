import { config } from './config.js'
import { bus, type PlannedBall } from './events.js'
import { complete, groundedNames, isGrounded, llmEnabled, parseJson } from './llm.js'
import { formatOvers } from './scorecard.js'
import { matches } from './match.js'
import type { Ball } from './types.js'

const SYSTEM = `You are a lively cricket commentator. You receive a JSON array of deliveries from one innings. For EACH delivery write exactly ONE vivid, natural commentary line of 10 to 20 words (not just the score). Use only facts present in that delivery's JSON: do not invent players, scores, numbers, records or statistics, and vary the wording. A run out is never credited to the bowler. No hashtags or emojis. Reply with JSON only: {"lines":[{"i": number, "text": string}]} with one entry per delivery, using the same "i".`

function facts(b: Ball) {
  return {
    over: `${b.over}.${b.ball}`,
    batter: b.batter,
    bowler: b.bowler,
    runsOffBat: b.runs,
    extras: b.extras,
    extraType: b.extraType,
    legalDelivery: b.legal,
    wicket: b.wicket,
    dismissal: b.wicketKind,
    batterOut: b.outPlayer,
    scoreAfterBall: `${b.score.runs}/${b.score.wickets}`,
    oversAfterBall: formatOvers(b.score.legalBalls)
  }
}

export function templateCommentary(b: Ball): string {
  const at = `${b.over}.${b.ball}`
  if (b.wicket && b.wicketKind === 'run out') {
    return `RUN OUT! ${b.outPlayer} is short of the crease. ${b.score.runs}/${b.score.wickets}.`
  }
  if (b.wicket) {
    return `OUT! ${b.bowler} strikes and ${b.outPlayer} is gone, ${b.wicketKind}. ${b.score.runs}/${b.score.wickets}.`
  }
  if (b.extraType === 'wide') return `Wide from ${b.bowler}, ${b.extras} to the total.`
  if (b.extraType === 'noball') {
    return b.runs
      ? `No ball! ${b.batter} gets ${b.runs} off the free hit chance, ${b.extras + b.runs} in all.`
      : `No ball from ${b.bowler}, ${b.extras} extra.`
  }
  if (b.extraType === 'bye') return `Byes! ${b.extras} run${b.extras > 1 ? 's' : ''} sneak through to the total.`
  if (b.extraType === 'legbye') return `Leg byes, ${b.extras} run${b.extras > 1 ? 's' : ''} off the pads.`
  if (b.runs === 6) return `SIX! ${b.batter} sends ${b.bowler} high and handsome into the stands.`
  if (b.runs === 4) return `FOUR! ${b.batter} finds the gap off ${b.bowler}.`
  if (b.runs === 0) return `Dot ball. ${b.bowler} keeps ${b.batter} quiet at ${at}.`
  return `${b.batter} works ${b.bowler} for ${b.runs} run${b.runs > 1 ? 's' : ''}.`
}

export function validCommentary(text: string, b: Ball): boolean {
  if (!text || text.length > 220 || text.includes('\n')) return false
  const data = JSON.stringify(facts(b))
  const names = [b.batter, b.bowler, b.outPlayer].filter((n): n is string => !!n)
  return isGrounded(text, data) && groundedNames(text, names)
}

function asBall(matchId: string, step: PlannedBall): Ball {
  return { ...step.d, matchId, seq: 0, commentary: null, score: step.score, createdAt: '' }
}

export function parseBatch(raw: string | null, steps: PlannedBall[], matchId: string): Map<number, string> {
  const out = new Map<number, string>()
  const parsed = parseJson<{ lines: ({ i: number; text: string } | string)[] }>(raw)
  if (!parsed || !Array.isArray(parsed.lines)) return out
  parsed.lines.forEach((entry, idx) => {
    const i = typeof entry === 'string' ? idx : entry?.i
    const text = (typeof entry === 'string' ? entry : entry?.text)?.replace(/^["']|["']$/g, '').trim()
    const step = steps[i as number]
    if (step && text && validCommentary(text, asBall(matchId, step))) out.set(step.ordinal, text)
  })
  return out
}

const lines = new Map<string, string>()
const shown = new Set<string>()
const key = (matchId: string, innings: number, ordinal: number) => `${matchId}:${innings}:${ordinal}`

function publish(b: Ball, text: string) {
  try {
    matches.setCommentary(b.matchId, b.seq, text)
  } catch {}
}

function prune(innings: number) {
  for (const k of [...lines.keys(), ...shown]) {
    if (Number(k.split(':')[1]) < innings - 2) {
      lines.delete(k)
      shown.delete(k)
    }
  }
}

async function planBatch(matchId: string, innings: number, steps: PlannedBall[]) {
  prune(innings)
  if (!config.llmCommentary || !llmEnabled()) return
  const payload = steps.map((s, i) => ({ i, ...facts(asBall(matchId, s)) }))
  const raw = await complete({
    system: SYSTEM,
    prompt: JSON.stringify(payload),
    json: true,
    maxTokens: 60 * steps.length + 200,
    temperature: 0.7,
    timeoutMs: 25000,
    models: [config.groqFastModel, config.groqModel],
    reserve: 30
  })
  const ready = parseBatch(raw, steps, matchId)
  for (const [ordinal, text] of ready) {
    const k = key(matchId, innings, ordinal)
    lines.set(k, text)
    if (shown.has(k)) {
      const ball = matches.ballAt(matchId, innings, ordinal)
      if (ball) publish(ball, text)
    }
  }
}

export function registerCommentary() {
  bus.on('plan', e => {
    planBatch(e.matchId, e.innings, e.steps).catch(err => console.error('commentary batch failed', err))
  })
  bus.on('ball', b => {
    const ordinal = matches.ordinalOf(b)
    const k = key(b.matchId, b.innings, ordinal)
    shown.add(k)
    const text = lines.get(k) ?? templateCommentary(b)
    setImmediate(() => publish(b, text))
  })
}

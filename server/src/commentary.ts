import { config } from './config.js'
import { bus } from './events.js'
import { complete, groundedNames, isGrounded, llmEnabled } from './llm.js'
import { formatOvers } from './scorecard.js'
import { matches } from './match.js'
import type { Ball } from './types.js'

const MAX_INFLIGHT = 3
const MAX_QUEUE = 20

const SYSTEM = `You are a lively cricket commentator. Write exactly ONE line (max 22 words) about the single delivery described in the JSON. Use only facts present in the JSON: do not invent players, scores, numbers, records or statistics. A run out is never credited to the bowler. No hashtags or emojis. Output the line only.`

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

function publish(b: Ball, text: string) {
  try {
    matches.setCommentary(b.matchId, b.seq, text)
  } catch {}
}

let inflight = 0
const queue: Ball[] = []

async function generate(b: Ball) {
  const raw = await complete({
    system: SYSTEM,
    prompt: JSON.stringify(facts(b)),
    maxTokens: 70,
    temperature: 0.7,
    timeoutMs: 4000,
    model: config.groqFastModel,
    reserve: 3
  })
  const text = raw?.replace(/^["']|["']$/g, '').trim() ?? ''
  publish(b, validCommentary(text, b) ? text : templateCommentary(b))
}

function pump() {
  while (inflight < MAX_INFLIGHT && queue.length) {
    const b = queue.shift()!
    inflight += 1
    generate(b)
      .catch(() => publish(b, templateCommentary(b)))
      .finally(() => {
        inflight -= 1
        pump()
      })
  }
}

const notable = (b: Ball) => b.wicket || b.runs >= 4 || b.extraType === 'noball'

export function wantsAi(b: Ball) {
  if (!llmEnabled() || config.llmCommentary === 'off') return false
  return config.llmCommentary === 'all' || notable(b)
}

export function registerCommentary() {
  bus.on('ball', b => {
    if (!wantsAi(b) || queue.length >= MAX_QUEUE) {
      setImmediate(() => publish(b, templateCommentary(b)))
      return
    }
    queue.push(b)
    pump()
  })
}

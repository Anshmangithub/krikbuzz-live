import type { Ball } from '../types'

export const formatOvers = (legalBalls: number) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`

export const runRate = (runs: number, legalBalls: number) =>
  legalBalls ? ((runs * 6) / legalBalls).toFixed(2) : '0.00'

export function chip(b: Ball): { label: string; tone: string } {
  if (b.wicket) return { label: 'W', tone: 'bg-wicket text-[#12060a]' }
  const total = b.runs + b.extras
  if (b.extraType === 'wide') return { label: total > 1 ? `${total}Wd` : 'Wd', tone: 'bg-gold/20 text-gold' }
  if (b.extraType === 'noball') return { label: b.runs ? `${total}Nb` : 'Nb', tone: 'bg-gold/20 text-gold' }
  if (b.extraType === 'bye') return { label: `${b.extras}B`, tone: 'bg-four/25 text-[#a9cbff]' }
  if (b.extraType === 'legbye') return { label: `${b.extras}Lb`, tone: 'bg-four/25 text-[#a9cbff]' }
  if (b.runs === 6) return { label: '6', tone: 'bg-brand text-[#02130d]' }
  if (b.runs === 4) return { label: '4', tone: 'bg-four text-[#04101f]' }
  if (b.runs === 0) return { label: '•', tone: 'bg-line text-muted' }
  return { label: String(b.runs), tone: 'bg-[#243b55] text-ink' }
}

export const shortName = (team: string) =>
  team
    .split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()

export function describe(b: Ball) {
  if (b.wicket) return `OUT, ${b.outPlayer} ${b.wicketKind}`
  const total = b.runs + b.extras
  if (b.extraType === 'wide') return `Wide, ${total} run${total > 1 ? 's' : ''}`
  if (b.extraType === 'noball') return `No ball, ${total} run${total > 1 ? 's' : ''}`
  if (b.extraType === 'bye') return `${b.extras} bye${b.extras > 1 ? 's' : ''}`
  if (b.extraType === 'legbye') return `${b.extras} leg bye${b.extras > 1 ? 's' : ''}`
  if (b.runs === 0) return 'Dot ball'
  if (b.runs === 4) return 'FOUR'
  if (b.runs === 6) return 'SIX'
  return `${b.runs} run${b.runs > 1 ? 's' : ''}`
}

export function nextOver(b: Ball, overs: number): { innings: number; over: number } {
  const ended =
    b.score.legalBalls >= overs * 6 ||
    b.score.wickets >= 10 ||
    (b.score.target !== null && b.score.runs >= b.score.target)
  if (ended || b.over + 1 >= overs) return { innings: b.innings + 1, over: 0 }
  return { innings: b.innings, over: b.over + 1 }
}

export function timeAgo(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 5) return 'now'
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h`
}

export class SlidingWindow {
  private hits = new Map<string, number[]>()

  constructor(
    private limit: number,
    private windowMs: number
  ) {
    setInterval(() => this.sweep(), windowMs * 2).unref()
  }

  hit(key: string, now = Date.now()) {
    const cutoff = now - this.windowMs
    const list = (this.hits.get(key) ?? []).filter(t => t > cutoff)
    if (list.length >= this.limit) {
      this.hits.set(key, list)
      return { ok: false, retryAfterMs: list[0] + this.windowMs - now }
    }
    list.push(now)
    this.hits.set(key, list)
    return { ok: true, retryAfterMs: 0 }
  }

  private sweep() {
    const cutoff = Date.now() - this.windowMs
    for (const [k, list] of this.hits) {
      if (!list.length || list[list.length - 1] <= cutoff) this.hits.delete(k)
    }
  }
}

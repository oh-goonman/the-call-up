export type Rng = { next(): number; getState(): number }

// mulberry32: 상태가 uint32 하나라 저장·복원이 쉽다
export function rngFromState(state: number): Rng {
  let s = state >>> 0
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    getState: () => s,
  }
}

export const createRng = (seed: number): Rng => rngFromState(seed)

export const randInt = (rng: Rng, min: number, max: number): number =>
  min + Math.floor(rng.next() * (max - min + 1))

export const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng.next() * items.length)]

export function pickWeighted<T extends string>(rng: Rng, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][]
  let x = rng.next() * entries.reduce((s, [, w]) => s + w, 0)
  for (const [k, w] of entries) {
    if (w <= 0) continue
    if ((x -= w) < 0) return k
  }
  return entries.filter(([, w]) => w > 0).at(-1)![0]
}

export function normal(rng: Rng, mean: number, sd: number): number {
  const u = 1 - rng.next() // (0,1] so log is finite
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next())
}

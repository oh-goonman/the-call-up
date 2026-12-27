// 실험실 공용 통계·출력 도우미

export type Pool = { workers: number; run<T>(tasks: unknown[]): Promise<T[]> }
export type Opts = Record<string, string>

export const num = (o: Opts, k: string, d: number) => (o[k] === undefined ? d : Number(o[k]))
export const list = (o: Opts, k: string): string[] | undefined => o[k]?.split(',').map(s => s.trim()).filter(Boolean)

export function meanSe(xs: number[]): { mean: number; se: number; sd: number } {
  const n = xs.length, mean = xs.reduce((s, x) => s + x, 0) / n
  const sd = n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : NaN
  return { mean, se: sd / Math.sqrt(n), sd }
}

export const f = (x: number, d = 3) => (x >= 0 ? '+' : '') + x.toFixed(d)
export const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`

/** 한국어가 섞인 표를 고정폭으로 맞춘다(한글은 두 칸) */
const width = (s: string) => [...s].reduce((w, c) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(c) ? 2 : 1), 0)
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - width(s)))
export function table(rows: string[][]): string {
  const ws = rows[0].map((_, i) => Math.max(...rows.map(r => width(r[i] ?? ''))))
  return rows.map(r => r.map((c, i) => pad(c, ws[i])).join('  ').trimEnd()).join('\n')
}

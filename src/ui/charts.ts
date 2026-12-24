const NS = 'http://www.w3.org/2000/svg'
type Attrs = Record<string, string | number | undefined>
/** SVG 요소 만들기(HTML용 h는 이름공간이 달라 쓸 수 없다) */
export function svg(tag: string, attrs: Attrs = {}, ...kids: (SVGElement | string | null | false)[]): SVGElement {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v))
  for (const k of kids) if (k) el.append(k)
  return el
}

const M = { l: 46, r: 12, t: 12, b: 26 }
const nice = (lo: number, hi: number): [number, number] => { const pad = (hi - lo || 0.1) * 0.12; return [Math.max(0, lo - pad), hi + pad] }

export type Series = { name: string; color: string; values: number[]; dash?: string }
/** 꺾은선 그래프. x는 순서(경기 번호), bands는 x 구간을 칠하고, ref는 가로 기준선 */
/** 차트 바깥 틀 */
export const chartFrame = (W: number, H: number, kids: (SVGElement | null)[]): SVGElement =>
  svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', style: 'max-width:100%;height:auto;background:#fff;border:1px solid #e5e7eb;border-radius:8px' }, ...kids)

export function lineChart(o: { width?: number; height?: number; series: Series[]; xLabels: string[]; bands?: { from: number; to: number; color: string }[]; ref?: { y: number; label: string }; yFmt?: (v: number) => string }): SVGElement {
  const W = o.width ?? 620, H = o.height ?? 240, n = o.xLabels.length, fmt = o.yFmt ?? (v => v.toFixed(3).replace(/^0/, ''))
  const all = o.series.flatMap(s => s.values).concat(o.ref ? [o.ref.y] : []), [lo, hi] = nice(Math.min(...all), Math.max(...all))
  const x = (i: number) => M.l + (n > 1 ? (i / (n - 1)) * (W - M.l - M.r) : (W - M.l - M.r) / 2), y = (v: number) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b)
  const ticks = [0, 1, 2, 3].map(i => lo + ((hi - lo) * i) / 3)
  const kids: (SVGElement | null)[] = [
    ...(o.bands ?? []).map(b => svg('rect', { x: x(b.from) - (n > 1 ? (W - M.l - M.r) / (n - 1) / 2 : 0), y: M.t, width: Math.max(2, x(b.to) - x(b.from) + (n > 1 ? (W - M.l - M.r) / (n - 1) : 0)), height: H - M.t - M.b, fill: b.color, opacity: 0.18 })),
    ...ticks.flatMap(t => [svg('line', { x1: M.l, x2: W - M.r, y1: y(t), y2: y(t), stroke: '#e5e7eb' }), svg('text', { x: M.l - 6, y: y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#667085' }, fmt(t))]),
    o.ref ? svg('line', { x1: M.l, x2: W - M.r, y1: y(o.ref.y), y2: y(o.ref.y), stroke: '#9ca3af', 'stroke-dasharray': '4 3' }) : null,
    o.ref ? svg('text', { x: W - M.r, y: y(o.ref.y) - 4, 'text-anchor': 'end', 'font-size': 11, fill: '#667085' }, `${o.ref.label} ${fmt(o.ref.y)}`) : null,
    ...o.series.map(s => svg('polyline', { points: s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash, 'stroke-linejoin': 'round' })),
    ...[0, Math.floor((n - 1) / 2), n - 1].filter((v, i, a) => n > 0 && a.indexOf(v) === i).map(i => svg('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', 'font-size': 11, fill: '#667085' }, o.xLabels[i])),
  ]
  return chartFrame(W, H, kids)
}

/** 분포도(막대 그래프). bins는 [lo, hi) 구간별 경기 수, mean과 ±sd를 겹쳐 그린다 */
export function histogram(o: { width?: number; height?: number; bins: { lo: number; hi: number; n: number }[]; mean: number; sd: number; fmt?: (v: number) => string }): SVGElement {
  const W = o.width ?? 620, H = o.height ?? 220, max = Math.max(1, ...o.bins.map(b => b.n)), lo = o.bins[0].lo, hi = o.bins.at(-1)!.hi, fmt = o.fmt ?? (v => v.toFixed(1))
  const x = (v: number) => M.l + ((v - lo) / (hi - lo)) * (W - M.l - M.r), y = (n: number) => M.t + (1 - n / max) * (H - M.t - M.b)
  const kids: (SVGElement | null)[] = [
    svg('rect', { x: x(Math.max(lo, o.mean - o.sd)), y: M.t, width: x(Math.min(hi, o.mean + o.sd)) - x(Math.max(lo, o.mean - o.sd)), height: H - M.t - M.b, fill: '#3b82f6', opacity: 0.1 }),
    ...o.bins.map(b => svg('rect', { x: x(b.lo) + 2, y: y(b.n), width: Math.max(1, x(b.hi) - x(b.lo) - 4), height: H - M.b - y(b.n), fill: '#3b82f6', rx: 3 })),
    ...o.bins.map(b => (b.n ? svg('text', { x: (x(b.lo) + x(b.hi)) / 2, y: y(b.n) - 3, 'text-anchor': 'middle', 'font-size': 11, fill: '#344054' }, String(b.n)) : null)),
    svg('line', { x1: x(o.mean), x2: x(o.mean), y1: M.t, y2: H - M.b, stroke: '#1d4ed8', 'stroke-width': 2 }),
    svg('text', { x: x(o.mean) + 4, y: M.t + 10, 'font-size': 11, fill: '#1d4ed8' }, `평균 ${fmt(o.mean)}`),
    svg('line', { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, stroke: '#9ca3af' }),
    ...o.bins.filter((_, i) => i % 2 === 0).map(b => svg('text', { x: x(b.lo), y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: '#667085' }, fmt(b.lo))),
  ]
  return chartFrame(W, H, kids)
}

/** 막대 그래프. bins는 이름표와 개수(색은 선택). 아래에 이름표, 막대 위에 개수 */
export function barChart(o: { width?: number; height?: number; bins: { label: string; n: number; color?: string }[]; yLabel?: string }): SVGElement {
  const W = o.width ?? 620, H = o.height ?? 220, max = Math.max(1, ...o.bins.map(b => b.n)), n = o.bins.length, bw = (W - M.l - M.r) / n
  const y = (v: number) => M.t + 14 + (1 - v / max) * (H - M.t - M.b - 14)
  const kids: (SVGElement | null)[] = [
    ...o.bins.map((b, i) => svg('rect', { x: M.l + i * bw + 2, y: y(b.n), width: Math.max(1, bw - 4), height: H - M.b - y(b.n), fill: b.color ?? '#3b82f6', rx: 3 })),
    ...o.bins.map((b, i) => (b.n ? svg('text', { x: M.l + (i + 0.5) * bw, y: y(b.n) - 3, 'text-anchor': 'middle', 'font-size': 11, fill: '#344054' }, String(b.n)) : null)),
    svg('line', { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, stroke: '#9ca3af' }),
    ...o.bins.map((b, i) => (n <= 12 || i % 2 === 0 ? svg('text', { x: M.l + (i + 0.5) * bw, y: H - 8, 'text-anchor': 'middle', 'font-size': 11, fill: '#667085' }, b.label) : null)),
  ]
  return chartFrame(W, H, kids)
}

import { RATING_MAX, RATING_MIN } from '../career/generate'
import { svg } from './charts'
import { h } from './dom'

/** 꼭짓점 하나: 이름, 지금 값, 그 아래 작은 줄(변화·진행도 등) */
export type RadarAxis = { label: string; value: number; sub?: string }
/** 겹쳐 그리는 비교 도형(지난 시즌·입단 때 등). values는 axes와 같은 순서 */
export type RadarOverlay = { name: string; values: number[]; dash: string; color: string }

const W = 440, H = 330, CX = W / 2, CY = 168, R = 104
const RINGS = [30, 40, 50, 60, 70, 80], AVERAGE = 50

/** 각 꼭짓점의 각도: 첫 축이 위, 시계 방향 */
const angle = (i: number, n: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n
/** 능력치(20~80)를 중심에서의 거리로 */
export const radius = (v: number) => (Math.min(RATING_MAX, Math.max(RATING_MIN, v)) - RATING_MIN) / (RATING_MAX - RATING_MIN) * R
const point = (i: number, n: number, r: number) => [CX + r * Math.cos(angle(i, n)), CY + r * Math.sin(angle(i, n))] as const
const polygon = (values: number[]) => values.map((v, i) => point(i, values.length, radius(v)).map(x => x.toFixed(1)).join(',')).join(' ')

/**
 * 능력치 육각(축 수만큼) 방사형 차트. 50(리그 평균) 테두리는 진하게, 지금 값은 채운 도형, 비교 도형은 선만 겹친다.
 * 범례와 읽어 주는 글(aria-label)을 함께 붙인다.
 */
export function radarChart(o: { axes: RadarAxis[]; overlays?: RadarOverlay[]; title: string }): HTMLElement {
  const n = o.axes.length, overlays = o.overlays ?? []
  const ring = (v: number) => svg('polygon', { points: polygon(Array(n).fill(v)), fill: 'none', stroke: v === AVERAGE ? '#98a2b3' : '#e5e7eb', 'stroke-width': v === AVERAGE ? 1.5 : 1 })
  const spokes = o.axes.map((_, i) => { const [x, y] = point(i, n, R); return svg('line', { x1: CX, y1: CY, x2: x, y2: y, stroke: '#e5e7eb' }) })
  const labels = o.axes.map((a, i) => {
    const [x, y] = point(i, n, R + 18), cos = Math.cos(angle(i, n))
    const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end'
    const top = Math.sin(angle(i, n)) < -0.9 ? -14 : 0   // 위 꼭짓점은 두 줄을 위로 올린다
    return svg('text', { x, y: y + top, 'text-anchor': anchor, 'font-size': 13, fill: '#1d2939' },
      svg('tspan', { x, 'font-weight': 700 }, `${a.label} ${Math.round(a.value)}`),
      a.sub ? svg('tspan', { x, dy: 15, 'font-size': 11, fill: '#667085' }, a.sub) : null)
  })
  const chart = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.title}: ${o.axes.map(a => `${a.label} ${Math.round(a.value)}`).join(', ')}`, class: 'radar' },
    ...RINGS.map(ring), ...spokes,
    svg('text', { x: CX + 3, y: CY - radius(AVERAGE) - 3, 'font-size': 10, fill: '#98a2b3' }, '50'),
    ...overlays.map(ov => svg('polygon', { points: polygon(ov.values), fill: 'none', stroke: ov.color, 'stroke-width': 1.5, 'stroke-dasharray': ov.dash })),
    svg('polygon', { points: polygon(o.axes.map(a => a.value)), fill: 'var(--blue-500, #2e6fd8)', 'fill-opacity': 0.22, stroke: 'var(--blue-500, #2e6fd8)', 'stroke-width': 2 }),
    ...o.axes.map((a, i) => { const [x, y] = point(i, n, radius(a.value)); return svg('circle', { cx: x, cy: y, r: 3, fill: 'var(--blue-500, #2e6fd8)' }) }),
    ...labels)
  const legend = h('p', { className: 'note radar-legend' },
    h('span', {}, h('i', { className: 'swatch now' }), '지금'),
    ...overlays.map(ov => h('span', {}, h('i', { className: 'swatch', style: `border-top: 2px ${ov.dash ? 'dashed' : 'solid'} ${ov.color}` }), ov.name)),
    h('span', {}, h('i', { className: 'swatch', style: 'border-top: 2px solid #98a2b3' }), '50 = 리그 평균'))
  return h('div', { className: 'radar-box' }, chart, legend)
}

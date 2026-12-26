import { popularityBand } from '../career/popularity'
import { h } from './dom'

/** 신뢰도 다섯 구간: 숫자 대신 표정으로 보인다 */
export type TrustBand = 'worst' | 'bad' | 'normal' | 'good' | 'best'
const BANDS: { band: TrustBand; from: number; label: string; color: string; mouth: string }[] = [
  { band: 'best', from: 80, label: '매우 높음', color: '#42A5F5', mouth: 'M20 47 C28 69 52 69 60 47' },
  { band: 'good', from: 60, label: '높음', color: '#66BB6A', mouth: 'M23 48 Q40 65 57 48' },
  { band: 'normal', from: 40, label: '보통', color: '#FFD740', mouth: 'M23 51 H57' },
  { band: 'bad', from: 20, label: '낮음', color: '#FFA726', mouth: 'M23 55 Q40 40 57 55' },
  { band: 'worst', from: 0, label: '매우 낮음', color: '#EF5350', mouth: 'M23 58 Q40 32 57 58' },
]

/** 신뢰도(0~100)의 구간: 0~19 매우 낮음, 20~39 낮음, 40~59 보통, 60~79 높음, 80~100 매우 높음 */
export function trustBand(trust: number): { band: TrustBand; label: string } {
  const b = BANDS.find(x => trust >= x.from) ?? BANDS[BANDS.length - 1]
  return { band: b.band, label: b.label }
}

/** 표정 아이콘(원·눈·입). 사용자가 준 다섯 구간 SVG. what은 읽어 주는 이름(신뢰·인기), label은 그 구간 이름 */
function faceIcon(value: number, what: string, label: string, size: number): HTMLElement {
  const b = BANDS.find(x => value >= x.from) ?? BANDS[BANDS.length - 1]
  const icon = h('span', { className: `trust-face ${b.band}`, role: 'img', 'aria-label': `${what} ${label}`, title: `${what} ${label}`, style: `display:inline-block;width:${size}px;height:${size}px;vertical-align:middle` })
  // 정해진 모양만 그리는 고정 문자열이다(사용자 입력이 들어가지 않는다)
  icon.innerHTML = `<svg viewBox="0 0 80 80" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="40" cy="40" r="39" fill="${b.color}"/>`
    + `<circle cx="26" cy="31" r="5.2" fill="#1C1B1F"/><circle cx="54" cy="31" r="5.2" fill="#1C1B1F"/><path d="${b.mouth}" fill="none" stroke="#1C1B1F" stroke-width="4" stroke-linecap="round"/></svg>`
  return icon
}

/** 신뢰 표정. label을 주면 옆에 구간 이름도 적는다 */
export function trustFace(trust: number, o: { size?: number; label?: boolean } = {}): HTMLElement {
  const label = trustBand(trust).label, icon = faceIcon(trust, '신뢰', label, o.size ?? 22)
  return o.label ? h('span', { className: 'trust', style: 'display:inline-flex;align-items:center;gap:6px' }, icon, label) : icon
}

/** 팬 반응(인기 0~100): 신뢰와 같은 다섯 구간 표정(같은 경계 0·20·40·60·80), 구간 이름만 인기용. 숫자는 보이지 않는다 */
export function popularityFace(popularity: number, o: { size?: number } = {}): HTMLElement {
  return faceIcon(popularity, '인기', popularityBand(popularity).label, o.size ?? 22)
}

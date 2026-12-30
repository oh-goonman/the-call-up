import { COMPETITION_KO, WALL_KO, type Competition, type Tier } from '../career/competition'
import { LEVEL_NAME_KO } from '../data/teams'
import { h } from './dom'

const TONE: Record<Tier, string> = { low: 'green', mid: 'gray', high: 'red' }

/** 구단 제안(입단·FA)의 당장 경쟁과 메이저 벽. 까닭은 배정 레벨·위 단계의 같은 포지션 수와 메이저 주전의 나이·계약 */
export function competitionLine(c: Competition, level: string, isP: boolean): HTMLElement {
  const name = (l: string) => (l === 'MLB' ? '메이저' : LEVEL_NAME_KO[l as 'ROK'])
  const chip = (tier: Tier, text: string) => h('span', { className: `form-chip ${TONE[tier]}` }, text)
  const starter = c.starter ? `메이저 ${isP ? '5선발' : '주전'} ${c.starter.age}세 · 종합 ${c.starter.overall} · 계약 ${c.starter.years}년` : ''
  const near = [`${name(level)} 같은 포지션 ${c.rivals}명`, ...(c.upperLevel ? [`${name(c.upperLevel)} ${c.upper}명`] : [])]
  // 메이저 계약이면 벽이 곧 당장 경쟁이라 한 줄만 보인다
  if (!c.wall) return h('span', { className: 'compete' }, chip(c.tier, COMPETITION_KO[c.tier]), [...near, ...(starter ? [starter] : [])].join(' · '))
  return h('span', { className: 'compete' }, h('span', {}, chip(c.tier, COMPETITION_KO[c.tier]), near.join(' · ')),
    h('span', {}, chip(c.wall, WALL_KO[c.wall]), starter || '메이저에 같은 포지션이 없음'))
}

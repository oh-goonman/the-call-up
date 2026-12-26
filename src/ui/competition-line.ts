import { COMPETITION_KO, type Competition } from '../career/competition'
import { LEVEL_NAME_KO } from '../data/teams'
import { h } from './dom'

/** 구단 제안(입단·FA)의 경쟁 강도 칩과 그 까닭(배정 레벨·위 레벨의 같은 포지션 수, 메이저 주전의 나이·계약) */
export function competitionLine(c: Competition, level: string, isP: boolean): HTMLElement {
  const tone = { low: 'green', mid: 'gray', high: 'red' }[c.tier]
  const parts = [`${level === 'MLB' ? '메이저' : LEVEL_NAME_KO[level as 'ROK']} 같은 포지션 ${c.rivals}명`, ...(level === 'MLB' ? [] : [`위 레벨 ${c.upper}명`]),
    ...(c.starter ? [`메이저 ${isP ? '5선발' : '주전'} ${c.starter.age}세 · 종합 ${c.starter.overall} · 계약 ${c.starter.years}년`] : [])]
  return h('span', { className: 'compete' }, h('span', { className: `form-chip ${tone}` }, COMPETITION_KO[c.tier]), parts.join(' · '))
}

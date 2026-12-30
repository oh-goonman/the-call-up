import { COMPETITION_KO, WALL_KO, type Competition } from '../career/competition'
import { LEVEL_NAME_KO } from '../data/teams'
import { h } from './dom'

/**
 * 구단 제안(입단·FA)의 경쟁 칩과 까닭(배정 레벨·위 단계의 같은 포지션 수, 메이저 주전의 나이·계약).
 * 칩은 당장 경쟁이고, 메이저 벽은 주전 설명의 글자색으로 보인다(메이저 계약이면 벽이 없다)
 */
export function competitionLine(c: Competition, level: string, isP: boolean): HTMLElement {
  const name = (l: string) => (l === 'MLB' ? '메이저' : LEVEL_NAME_KO[l as 'ROK'])
  const near = [`${name(level)} 같은 포지션 ${c.rivals}명`, ...(c.upperLevel ? [`${name(c.upperLevel)} ${c.upper}명`] : [])].join(' · ')
  const starter = c.starter ? `메이저 ${isP ? '5선발' : '주전'} ${c.starter.age}세 · 종합 ${c.starter.overall} · 계약 ${c.starter.years}년` : ''
  return h('span', { className: 'compete' }, h('span', { className: `form-chip ${{ low: 'green', mid: 'gray', high: 'red' }[c.tier]}` }, COMPETITION_KO[c.tier]), near,
    starter ? ' · ' : null,
    starter ? h('span', { className: c.wall ? `wall ${c.wall}` : '', ...(c.wall && { title: WALL_KO[c.wall], 'aria-label': `${starter} (${WALL_KO[c.wall]})` }) }, starter) : null)
}

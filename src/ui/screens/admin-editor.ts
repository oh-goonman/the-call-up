/* 시험 선수의 값 바꾸기. 고친 값은 '적용'을 눌러야 들어간다 */
import { readEdit, type Edit } from '../../career/admin-player'
import { FIELD_POSITIONS } from '../../career/generate'
import { MENTAL_STYLES } from '../../career/style'
import { PITCH_INFO, PITCH_TYPES } from '../../sim/repertoire'
import { BATTER_STYLES, choices, PITCHER_STYLES, type StyleEffect } from '../../sim/styles'
import type { Ctx } from '../app'
import { h } from '../dom'
import { dropdown } from '../dropdown'
import { ratingLabel } from '../format'
import { posKo } from '../../career/rules'

const AXES = [['s1', '유형'], ['s2', '경기 스타일'], ['s3', '승부 성향'], ['s4', '멘탈'], ['s5', '운동 능력·구종 구성']] as const

export function editor(ctx: Ctx, closed: boolean): HTMLElement {
  const w = ctx.world!, isP = w.players[w.me.playerId].position === 'P'
  const d: Edit = (ctx.ui.adminDraft ??= readEdit(w)) // 다시 그려도 고치던 값이 남는다
  const number = (label: string, value: number, set: (v: number) => void) =>
    h('label', { className: 'field' }, h('span', {}, label),
      h('input', { type: 'number', value: String(value), oninput: (e: Event) => { const t = (e.target as HTMLInputElement).value; set(t.trim() === '' ? Number.NaN : Number(t)) } }))
  const table = (axis: 's1' | 's2' | 's3' | 's5') => (isP ? PITCHER_STYLES : BATTER_STYLES)[axis] as Record<string, StyleEffect>
  const style = ([axis, label]: (typeof AXES)[number]) => {
    const options = axis === 's4' ? Object.entries(MENTAL_STYLES).map(([value, v]) => ({ value, label: v.nameKo }))
      : choices(table(axis)).map(value => ({ value, label: table(axis)[value].nameKo }))
    return h('div', { className: 'field' }, h('span', {}, label), dropdown(label, options, d.styles[axis], v => { d.styles[axis] = v; ctx.refresh() }))
  }
  const group = (title: string, ...items: HTMLElement[]) => [h('h4', {}, title), h('div', { className: 'row' }, ...items)]
  return h('section', {}, h('h3', {}, '선수 조절'),
    ...group('능력치(20~80)', ...Object.entries(d.ratings).map(([k, v]) => number(ratingLabel(k as never), v, x => { d.ratings[k] = x }))),
    ...group('플레이스타일', ...AXES.map(style)),
    ...(isP ? group('구종 숙련도(0은 던지지 않음)', ...PITCH_TYPES.map(t => number(PITCH_INFO[t].nameKo, d.pitches![t] ?? 0, x => { d.pitches![t] = x })))
      : group('포지션 숙련도(0~100)', ...FIELD_POSITIONS.map(p => number(posKo(p), d.positions![p], x => { d.positions![p] = x })))),
    ...group('기타',
      number('나이', d.age, x => { d.age = x }), number('서비스 연차', d.service, x => { d.service = x }),
      number('연봉(만 달러)', d.salaryK / 10, x => { d.salaryK = x * 10 }), number('남은 메이저 계약(년)', d.years, x => { d.years = x }),
      number('감독 신뢰', d.trust.manager, x => { d.trust.manager = x }), number('코치 신뢰', d.trust.coach, x => { d.trust.coach = x }),
      number('프런트 신뢰', d.trust.front, x => { d.trust.front = x }), number('인기', d.popularity, x => { d.popularity = x })),
    h('div', { className: 'row' },
      h('button', { className: 'primary', disabled: ctx.ui.busy || closed, onclick: () => ctx.adminEdit(d) }, '적용'),
      h('button', { disabled: ctx.ui.busy, onclick: () => { ctx.ui.adminDraft = undefined; ctx.refresh() } }, '고친 값 버리기')))
}

import { canStep, defaultBonus, type Plan } from '../career/allocation'
import { gradeName, gradeValue } from '../sim/grade'
import { h } from './dom'

/**
 * 등급 포인트 배분판(생성 화면). rows는 화면에 보일 순서이고, 배분 대상이 아닌 자리(주무기·포심)는 값만 보인다.
 * value는 최종 시작 숙련도다(거리 차감과 추가 포인트가 반영된 값).
 */
export function allocationPanel<K extends string>(o: {
  title: string; plan: Plan<K>; main?: K; rows: { key: K; label: string; value: number; note?: string }[]
  onPoints: (points: Record<K, number>) => void; onBonus: (k: K) => void; onReset: () => void
}): HTMLElement {
  const { plan } = o, bonus = plan.bonusOn ?? defaultBonus(plan)
  const left = plan.budget - plan.keys.reduce((a, k) => a + plan.points[k], 0)
  const step = (k: K, label: string, d: 1 | -1) => h('button', {
    type: 'button', 'aria-label': `${label} ${d > 0 ? '올리기' : '내리기'}`,
    disabled: !canStep({ ...plan, bonusOn: bonus }, k, d, o.main),
    // 추가 포인트 자리는 지금 것으로 붙잡아 둔다(기본값이 다른 자리로 옮겨 가지 않게)
    onclick: () => { if (bonus) o.onBonus(bonus); o.onPoints({ ...plan.points, [k]: plan.points[k] + d }) },
  }, d > 0 ? '＋' : '−')
  return h('div', { className: 'alloc' }, h('h3', {}, o.title),
    h('p', { className: 'note' }, `남은 포인트 ${left}${plan.eligible.length ? ' · ★은 스타일 추가 1포인트' : ''}`),
    ...o.rows.map(r => {
      const mine = plan.keys.includes(r.key)
      return h('div', { className: 'alloc-row' }, h('span', {}, r.label), mine ? step(r.key, r.label, -1) : null,
        h('b', {}, gradeName(r.value || gradeValue(1))), mine ? step(r.key, r.label, 1) : null,
        mine && plan.eligible.includes(r.key) ? h('button', { type: 'button', 'aria-label': `${r.label}에 추가 포인트`, 'aria-pressed': String(bonus === r.key), disabled: plan.points[r.key as K] >= plan.max, onclick: () => o.onBonus(r.key) }, '★') : null,
        r.note ? h('small', {}, r.note) : null)
    }),
    h('button', { type: 'button', className: 'link', onclick: o.onReset }, '기본값으로'))
}

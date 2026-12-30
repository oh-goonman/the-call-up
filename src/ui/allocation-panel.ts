import { canSet, defaultBonus, type Plan } from '../career/allocation'
import { GRADES, gradeOf, gradeValue } from '../sim/grade'
import { h } from './dom'

/**
 * 등급 칸 배분판(생성 화면). rows는 화면에 보일 순서이고, 배분 대상이 아닌 자리(주무기·포심)는 칸을 누를 수 없다.
 * 칸은 최종 시작 숙련도다(far면 거리 때문에 한 등급 낮고, 스타일 추가 1포인트가 더해진다).
 */
export function allocationPanel<K extends string>(o: {
  title: string; plan: Plan<K>; main?: K; rows: { key: K; label: string; value: number; note?: string; far?: boolean }[]
  onPoints: (points: Record<K, number>) => void; onReset: () => void
}): HTMLElement {
  const bonus = o.plan.bonusOn ?? defaultBonus(o.plan), plan = { ...o.plan, bonusOn: bonus }
  const left = plan.budget - plan.keys.reduce((a, k) => a + plan.points[k], 0)
  return h('div', { className: 'alloc' }, h('h3', {}, o.title),
    h('p', { className: 'note' }, `남은 포인트 ${left}${!left && plan.keys.some(k => plan.points[k] > plan.min) ? ' · 올리려면 다른 칸을 먼저 낮추세요' : ''}`),
    ...o.rows.map(r => {
      const mine = plan.keys.includes(r.key), now = gradeOf(r.value || gradeValue(1))
      return h('div', { className: 'alloc-row' }, h('b', {}, r.label), r.key === bonus ? h('small', { title: '스타일 추가 1포인트', 'aria-label': '스타일 추가 1포인트' }, '★') : null, r.note ? h('small', {}, r.note) : null,
        h('div', { className: 'alloc-cells', role: 'group', 'aria-label': `${r.label} 숙련도` }, ...GRADES.map((name, i) => {
          const grade = i + 1, target = grade - (r.key === bonus ? 1 : 0) + (r.far ? 1 : 0)
          return h('button', {
            type: 'button', className: grade <= now ? 'on' : '', 'aria-label': `${r.label} ${name}`, 'aria-pressed': String(grade === now),
            disabled: !mine || grade === now || !canSet(plan, r.key, target, o.main),
            onclick: () => o.onPoints({ ...plan.points, [r.key]: target }),
          }, name)
        })))
    }),
    h('button', { type: 'button', className: 'link', onclick: o.onReset }, '기본값으로'))
}

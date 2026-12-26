import { extraSkill, FIELD_POSITIONS, MY_EXTRA_MAX, MY_POS_SPLIT, posGroup } from '../career/generate'
import { posKo } from '../career/rules'
import { ELIGIBLE_SKILL, type FieldPosition, type Position } from '../sim/types'
import { svg } from './charts'
import { h } from './dom'

/**
 * 야구장 그림에서 추가 포지션을 고른다. 주 포지션은 팀 색으로 채워 두고(누를 수 없다), 나머지 수비 위치를 눌러 넣고 뺀다.
 * 숙련도는 고른 수와 묶음(포수·내야·외야)에 따라 바로 보인다. 출전 기준에 못 미치는 자리는 흐리게 적는다.
 */
const W = 300, H = 262
/** 수비 위치의 화면 좌표(홈플레이트가 아래 가운데) */
const SPOT: Record<FieldPosition, { x: number; y: number }> = {
  C: { x: 150, y: 244 }, '1B': { x: 210, y: 168 }, '2B': { x: 180, y: 128 }, SS: { x: 120, y: 128 }, '3B': { x: 90, y: 168 },
  LF: { x: 62, y: 78 }, CF: { x: 150, y: 44 }, RF: { x: 238, y: 78 },
}
const HOME = { x: 150, y: 222 }, BASE = 60   // 내야 한 변(그림용)
const SHORT: Record<FieldPosition, string> = { C: '포수', '1B': '1루', '2B': '2루', '3B': '3루', SS: '유격', LF: '좌익', CF: '중견', RF: '우익' }

export function fieldPicker(o: { position: Position; extras: FieldPosition[]; onToggle: (p: FieldPosition) => void }): HTMLElement {
  const { position } = o, extras = o.extras.filter(x => x !== position), n = (extras.length + 1) as 1 | 2 | 3
  const at = (dx: number, dy: number) => `${HOME.x + dx},${HOME.y + dy}`
  const first = at(BASE * 0.707, -BASE * 0.707), second = at(0, -BASE * 1.414), third = at(-BASE * 0.707, -BASE * 0.707)
  const ground = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'field-art' },
    svg('path', { d: `M${HOME.x},${HOME.y} L${HOME.x - 150},${HOME.y - 150} A 212 212 0 0 1 ${HOME.x + 150},${HOME.y - 150} Z`, class: 'grass' }),
    svg('path', { d: `M${HOME.x},${HOME.y + 8} L${HOME.x - 78},${HOME.y - 70} A 110 110 0 0 1 ${HOME.x + 78},${HOME.y - 70} Z`, class: 'dirt' }),
    svg('polygon', { points: `${HOME.x},${HOME.y} ${first} ${second} ${third}`, class: 'infield' }),
    svg('line', { x1: HOME.x, y1: HOME.y, x2: HOME.x - 150, y2: HOME.y - 150, class: 'line' }), svg('line', { x1: HOME.x, y1: HOME.y, x2: HOME.x + 150, y2: HOME.y - 150, class: 'line' }),
    svg('circle', { cx: HOME.x, cy: HOME.y - BASE * 0.707, r: 6, class: 'mound' }),
    ...[first, second, third].map(p => { const [x, y] = p.split(',').map(Number); return svg('rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'base', transform: `rotate(45 ${x} ${y})` }) }))
  const full = extras.length >= MY_EXTRA_MAX
  const spots = FIELD_POSITIONS.map(p => {
    const main = p === position, on = extras.includes(p)
    const skill = main ? MY_POS_SPLIT[n][0] : on ? extraSkill(position, p, n as 2 | 3) : n < 3 ? extraSkill(position, p, (n + 1) as 2 | 3) : null   // 고르지 않은 자리는 넣었을 때의 값
    const blocked = !main && !on && full
    const label = main ? `${posKo(p)} 주 포지션 숙련도 ${skill}` : on ? `${posKo(p)} 추가 포지션 숙련도 ${skill} (누르면 뺍니다)` : blocked ? `${posKo(p)} (추가 포지션은 최대 ${MY_EXTRA_MAX}개)` : `${posKo(p)} 추가하면 숙련도 ${skill}`
    return h('button', {
      type: 'button', className: `spot${main ? ' main' : on ? ' on' : ''}${skill !== null && skill < ELIGIBLE_SKILL && (on || !main) ? ' low' : ''}`,
      'aria-pressed': main ? undefined : String(on), 'aria-disabled': main || blocked ? 'true' : undefined, 'aria-label': label, title: label,
      style: `left:${SPOT[p].x}px;top:${SPOT[p].y}px`, onclick: () => { if (!main && !blocked) o.onToggle(p) },
    }, h('b', {}, SHORT[p]), skill !== null && (main || on || !blocked) ? h('small', {}, String(skill)) : null)
  })
  const sameGroup = position === 'DH' ? null : posGroup(position as FieldPosition)
  return h('div', { className: 'field-box' },
    h('div', { className: 'field-pick', style: `width:${W}px;height:${H}px` }, ground, ...spots),
    h('p', { className: 'note' }, position === 'DH'
      ? `지명타자는 수비 숙련도가 없습니다. 추가 포지션(최대 ${MY_EXTRA_MAX}개)은 고른 수에 따라 ${MY_POS_SPLIT[2][1]}·${MY_POS_SPLIT[3][1]}을 받습니다.`
      : `추가 포지션은 최대 ${MY_EXTRA_MAX}개입니다. 같은 묶음(${sameGroup === 'C' ? '포수' : sameGroup === 'IF' ? '내야' : '외야'})은 숙련도를 더 받고, 다른 묶음은 덜 받아 출전 기준(${ELIGIBLE_SKILL}) 아래라 훈련으로 올려야 나설 수 있습니다. 숫자는 그 자리를 넣었을 때의 숙련도입니다.`))
}

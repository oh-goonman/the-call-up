import { posPlan, posSkillOf } from '../career/allocation'
import { FIELD_POSITIONS, MY_EXTRA_MAX } from '../career/generate'
import { gradeName } from '../sim/grade'
import { posKo } from '../career/rules'
import { ELIGIBLE_SKILL, type FieldPosition, type Position } from '../sim/types'
import { svg } from './charts'
import { h } from './dom'

/**
 * 야구장 그림에서 내 선수가 맡을 포지션을 모두 고른다(생성 화면). 처음 고른 자리가 주 포지션이고, 수비 위치를 두 개까지 더 고를 수 있다.
 * 투수(마운드)는 혼자만 고를 수 있고, 지명타자는 주 포지션으로만 고른다(지명타자 뒤에 수비 위치를 더할 수 있다).
 * 숙련도는 고른 수와 묶음(포수·내야·외야)에 따라 나뉘고, 고르지 않은 자리에는 넣었을 때의 값이 보인다.
 */
const W = 300, H = 262
/** 자리의 화면 좌표(홈플레이트가 아래 가운데). 지명타자는 그림 밖 왼쪽 아래 */
const SPOT: Record<Position, { x: number; y: number }> = {
  P: { x: 150, y: 182 }, C: { x: 150, y: 244 }, '1B': { x: 222, y: 166 }, '2B': { x: 190, y: 124 }, SS: { x: 110, y: 124 }, '3B': { x: 78, y: 166 },
  LF: { x: 60, y: 76 }, CF: { x: 150, y: 40 }, RF: { x: 240, y: 76 }, DH: { x: 38, y: 240 },
}
const HOME = { x: 150, y: 222 }, BASE = 60   // 내야 한 변(그림용)
/** 자리 버튼의 크기(가로로 긴 알약: 이름과 숙련도를 한 줄에). 위치는 transform 없이 잡는다(버튼을 누를 때의 축소 효과가 transform을 덮어써 버튼이 튀면 클릭이 빗나간다) */
const SPOT_W = 70, SPOT_H = 30
const SHORT: Record<Position, string> = { P: '투수', C: '포수', '1B': '1루', '2B': '2루', '3B': '3루', SS: '유격', LF: '좌익', CF: '중견', RF: '우익', DH: '지명' }
const ORDER: Position[] = ['P', ...FIELD_POSITIONS, 'DH']
export const MAX_POSITIONS = 1 + MY_EXTRA_MAX

/** 자리를 눌렀을 때의 새 선택(처음이 주 포지션). 처음에는 아무것도 고르지 않은 상태이고, 모두 빼면 다시 빈 선택이다 */
export function togglePosition(sel: Position[], p: Position): Position[] {
  if (sel.includes(p)) return sel.filter(x => x !== p)
  if (p === 'P') return ['P']                                                     // 투수는 혼자
  if (p === 'DH') return (['DH', ...sel.filter(x => x !== 'P')] as Position[]).slice(0, MAX_POSITIONS) // 지명타자는 주 포지션으로
  const rest = sel.filter(x => x !== 'P')
  return rest.length ? (rest.length < MAX_POSITIONS ? [...rest, p] : rest) : [p]
}

export function fieldPicker(o: { selected: Position[]; skills?: Partial<Record<FieldPosition, number>>; onChange: (next: Position[]) => void }): HTMLElement {
  const sel = o.selected, main = sel[0] as Position | undefined, n = sel.length as 0 | 1 | 2 | 3
  const at = (dx: number, dy: number) => `${HOME.x + dx},${HOME.y + dy}`
  const first = at(BASE * 0.707, -BASE * 0.707), second = at(0, -BASE * 1.414), third = at(-BASE * 0.707, -BASE * 0.707)
  const ground = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'field-art' },
    svg('path', { d: `M${HOME.x},${HOME.y} L${HOME.x - 150},${HOME.y - 150} A 212 212 0 0 1 ${HOME.x + 150},${HOME.y - 150} Z`, class: 'grass' }),
    svg('path', { d: `M${HOME.x},${HOME.y + 8} L${HOME.x - 78},${HOME.y - 70} A 110 110 0 0 1 ${HOME.x + 78},${HOME.y - 70} Z`, class: 'dirt' }),
    svg('polygon', { points: `${HOME.x},${HOME.y} ${first} ${second} ${third}`, class: 'infield' }),
    svg('line', { x1: HOME.x, y1: HOME.y, x2: HOME.x - 150, y2: HOME.y - 150, class: 'line' }), svg('line', { x1: HOME.x, y1: HOME.y, x2: HOME.x + 150, y2: HOME.y - 150, class: 'line' }),
    ...[first, second, third].map(p => { const [x, y] = p.split(',').map(Number); return svg('rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'base', transform: `rotate(45 ${x} ${y})` }) }))
  const pitcher = main === 'P'
  /** 그 자리의 숙련도(고른 자리) 또는 넣었을 때의 숙련도. 아무것도 고르지 않았거나 투수를 고른 동안, 투수·지명타자 자리는 없다 */
  const skillOf = (p: Position): number | null => {
    if (!main || p === 'P' || p === 'DH' || pitcher) return null
    if (sel.includes(p)) return o.skills?.[p as FieldPosition] ?? null
    return n < MAX_POSITIONS ? posSkillOf(main, posPlan([...sel, p], 'balanced'), p as FieldPosition) : null
  }
  const spots = ORDER.map(p => {
    const isMain = p === main, on = sel.includes(p), skill = skillOf(p)
    const blocked = !on && !pitcher && p !== 'P' && p !== 'DH' && sel.length >= MAX_POSITIONS
    const role = isMain ? '주 포지션' : on ? '추가 포지션' : ''
    const label = `${posKo(p)}${role ? ` · ${role}` : ''}${skill !== null && on ? ` · 숙련도 ${gradeName(skill)}` : ''}${blocked ? ` (포지션은 최대 ${MAX_POSITIONS}개)` : !on && skill !== null ? ` · 넣으면 숙련도 ${gradeName(skill)}` : ''}${on ? ' (누르면 뺍니다)' : ''}`
    return h('button', {
      type: 'button', className: `spot${p === 'DH' ? ' dh' : ''}${isMain ? ' main' : on ? ' on' : ''}${skill !== null && skill < ELIGIBLE_SKILL ? ' low' : ''}`,
      'aria-pressed': String(on), 'aria-disabled': blocked ? 'true' : undefined, 'aria-label': label, title: label,
      style: `left:${SPOT[p].x - SPOT_W / 2}px;top:${SPOT[p].y - SPOT_H / 2}px;width:${SPOT_W}px;height:${SPOT_H}px`, onclick: () => { if (!blocked) o.onChange(togglePosition(sel, p)) },
    }, h('b', {}, SHORT[p]), isMain && sel.length > 1 ? h('small', {}, skill === null ? '주' : `주 ${gradeName(skill)}`) : skill !== null && (on || !blocked) ? h('small', {}, gradeName(skill)) : null)
  })
  return h('div', { className: 'field-box' },
    h('div', { className: 'field-head' }, sel.length ? h('b', {}, sel.map(posKo).join(' · ')) : h('span', {}, '포지션을 고르세요')),
    h('div', { className: 'field-pick', style: `width:${W}px;height:${H}px` }, ground, ...spots))   // 설명은 선수 만들기 안내(create-guide)에 있다
}

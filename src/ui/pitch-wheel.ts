import type { PitcherStyles } from '../sim/types'
import { buildRepertoire, FAMILY_KO, MAIN_FAMILY, PITCH_INFO, PITCH_TYPES, REPERTOIRE_SIZE, repertoireProblem, type PitchType } from '../sim/repertoire'
import { svg } from './charts'
import { h } from './dom'

/**
 * 구종 방사형 선택. 중앙이 포심이고, 다른 구종은 공이 꺾이는 방향과 정도에 맞춰 둘레에 놓는다.
 * 세로(가라앉는 정도)는 엔진의 구종 효과(`row`)와 같은 순서이고, 좌우(팔 쪽·글러브 쪽)는 구종의 실제 성격에 맞춘 표시용 배치다. 경기 계산과는 무관하다.
 */
type S5 = NonNullable<PitcherStyles['s5']>
type Hand = 'L' | 'R'

/** 우투수 기준 위치(−1~1). x는 +가 팔 쪽(투수 손 쪽), y는 +가 아래 */
const BASE: Record<PitchType, [number, number]> = {
  four: [0, 0], two: [0.72, 0.16], change: [0.8, 0.72], cutter: [-0.62, -0.02], slider: [-0.86, 0.62], sweeper: [-1.05, 0.22],
  curve: [-0.4, 1.05], splitter: [0.1, 0.64], fork: [0.46, 1.06],
}
/** 좌투수는 좌우를 뒤집는다 */
export function wheelLayout(throws: Hand): Record<PitchType, { x: number; y: number }> {
  const flip = throws === 'L' ? -1 : 1
  return Object.fromEntries(PITCH_TYPES.map(t => [t, { x: BASE[t][0] * flip, y: BASE[t][1] }])) as Record<PitchType, { x: number; y: number }>
}

/** 이 구종을 누르면 안 되는 이유(없으면 null): 더 담을 수 없거나, 빼면 구성이 규칙에 어긋난다 */
export function toggleBlock(picked: PitchType[], t: PitchType, s5: S5): string | null {
  const [lo, hi] = REPERTOIRE_SIZE[s5]
  if (!picked.includes(t)) return picked.length >= hi ? `구종은 최대 ${hi}개입니다. 다른 구종을 먼저 빼세요` : null
  const next = picked.filter(x => x !== t)
  if (next.length < lo) return `구종은 최소 ${lo}개입니다`
  return repertoireProblem(next, s5)
}

const SHORT: Record<PitchType, string> = { four: '포심', two: '투심', cutter: '커터', slider: '슬라이더', curve: '커브', sweeper: '스위퍼', change: '체인지업', splitter: '스플리터', fork: '포크' }
const TRAIT: Record<PitchType, string> = {
  four: '존을 가장 잘 노리는 기준 구종. 뜬공이 늘어납니다',
  two: '땅볼이 늘고 맞히기 쉬운 편입니다',
  cutter: '조금 꺾여 땅볼이 늘고 맞히기 쉬운 편입니다',
  slider: '옆으로 꺾여 헛스윙을 끌어냅니다',
  curve: '크게 떨어져 헛스윙을 끌어내지만 존을 노리기 어렵습니다',
  sweeper: '크게 옆으로 꺾여 헛스윙을 끌어냅니다',
  change: '타이밍을 뺏는 느린 공으로 땅볼을 만듭니다',
  splitter: '가라앉는 공으로 땅볼과 헛스윙을 만듭니다',
  fork: '가장 크게 가라앉아 땅볼과 헛스윙을 만들지만 존 밖으로 갑니다',
}
const mphText = (t: PitchType): string => PITCH_INFO[t].mph === 0 ? '기준 구속' : `포심보다 ${Math.abs(PITCH_INFO[t].mph)}mph ${PITCH_INFO[t].mph < 0 ? '느림' : '빠름'}`

const W = 440, H = 232, CX = 220, CY = 38, SCALE = 150, END = 0.88, HIT = 44, HUB = 24   // 캔버스, 허브 위치, 1단위의 픽셀, 선이 끝나는 비율, 누르는 칸 크기, 허브 반지름

/**
 * 구종 휠. 중앙 허브가 포심이고 짧은 선이 방사형으로 뻗는다(선 끝이 그 구종). picked는 지금 고른 구종이고,
 * 눌렀을 때 바뀔 구성은 onToggle로 알린다(막힌 구종은 부르지 않는다). 고른 구종의 선은 팀 색으로 채워지고, 마우스를 올리거나 포커스하면 맨 위에 설명이 나온다.
 */
export function pitchWheel(o: { picked: PitchType[]; s5: S5; throws: Hand; onToggle: (t: PitchType) => void }): HTMLElement {
  const { picked, s5 } = o, pos = wheelLayout(o.throws), main = MAIN_FAMILY[s5]
  const bad = repertoireProblem(picked, s5), prof = bad ? null : buildRepertoire(picked, s5)
  const [lo, hi] = REPERTOIRE_SIZE[s5]
  const summary = [h('b', {}, `구종 ${picked.length}개`), h('small', {}, `${lo}~${hi}개${main ? ` · 주무기 ${FAMILY_KO[main]}` : ''}`)]
  const head = h('div', { className: 'wheel-head', 'aria-live': 'polite' }, ...summary)
  const show = (t: PitchType, why: string | null, on: boolean) => {
    const p = prof?.[t], isMain = on && !!main && PITCH_INFO[t].family === main && p === 80
    head.replaceChildren(h('b', {}, PITCH_INFO[t].nameKo), h('small', {}, `${FAMILY_KO[PITCH_INFO[t].family]}${p !== undefined ? ` · 숙련도 ${p}${isMain ? '(주무기)' : ''}` : ''} · ${mphText(t)}`), h('small', {}, TRAIT[t]),
      ...(why && !on ? [h('small', { className: 'why' }, why)] : []))
  }
  const reset = () => head.replaceChildren(...summary)
  const end = (t: PitchType) => ({ x: CX + pos[t].x * SCALE * END, y: CY + pos[t].y * SCALE * END })

  const spokes = PITCH_TYPES.filter(t => t !== 'four').map(t => {
    const on = picked.includes(t), blocked = !!toggleBlock(picked, t, s5)
    return svg('line', { x1: CX, y1: CY, x2: end(t).x, y2: end(t).y, class: `spoke${on ? ' on' : ''}${blocked && !on ? ' off' : ''}`, 'data-pitch': t })
  })
  const lines = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'wheel-lines' }, ...spokes)

  const hot = (t: PitchType, v: boolean) => { for (const l of spokes) if (l.getAttribute('data-pitch') === t) l.classList.toggle('hot', v) }
  const control = (t: PitchType): HTMLElement[] => {
    const on = picked.includes(t), why = toggleBlock(picked, t, s5), p = prof?.[t], hub = t === 'four'
    const e = hub ? { x: CX, y: CY } : end(t)
    const enter = () => { show(t, why, on); hot(t, true) }, leave = () => { reset(); hot(t, false) }
    const btn = h('button', {
      type: 'button', className: `hit${hub ? ' hub' : ''}${on ? ' on' : ''}${hub && main && PITCH_INFO.four.family === main && p === 80 ? ' main' : ''}`, 'aria-pressed': String(on), 'aria-disabled': why ? 'true' : undefined,
      'aria-label': `${PITCH_INFO[t].nameKo}${p !== undefined ? ` 숙련도 ${p}` : ''}${why ? ` (${why})` : ''}`,
      style: `left:${e.x - (hub ? HUB : HIT / 2)}px;top:${e.y - (hub ? HUB : HIT / 2)}px;${hub ? `width:${HUB * 2}px;height:${HUB * 2}px` : ''}`,
      onclick: () => { if (!why) o.onToggle(t) }, onmouseenter: enter, onmouseleave: leave, onfocus: enter, onblur: leave,
    }, hub ? h('span', {}, SHORT[t], on && p !== undefined ? h('b', {}, String(p)) : null) : null)
    if (hub) return [btn]
    // 이름 표지: 왼쪽 선은 선 끝 왼쪽에, 오른쪽은 오른쪽에, 가운데는 아래에 놓는다
    const side = pos[t].x < -0.3 ? 'l' : pos[t].x > 0.3 ? 'r' : 'c'
    const tag = h('span', { className: `tag ${side}${on ? ' on' : ''}${why && !on ? ' off' : ''}`, style: `left:${e.x}px;top:${e.y}px`, 'aria-hidden': 'true' }, SHORT[t])
    return [tag, btn]
  }
  const chosen = picked.length ? h('div', { className: 'wheel-picked' }, ...picked.map(t => h('span', {}, `${SHORT[t]}${prof?.[t] !== undefined ? ` ${prof[t]}` : ''}`))) : null
  return h('div', { className: 'wheel-box' }, head, h('div', { className: 'wheel', style: `width:${W}px;height:${H}px` }, lines, ...PITCH_TYPES.flatMap(control)), chosen)
}

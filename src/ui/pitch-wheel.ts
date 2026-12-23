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

const W = 420, H = 262, CX = 210, CY = 44, SCALE = 168, R = 29   // 캔버스, 중심, 1단위의 픽셀, 노드 반지름

/**
 * 구종 휠. picked는 지금 고른 구종이고, 눌렀을 때 바뀔 구성은 onToggle로 알린다(막힌 구종은 부르지 않는다).
 * 고른 구종 위에는 숙련도(주무기 외 구종 수에 따라 달라진다)가 보이고, 마우스를 올리거나 포커스하면 맨 위에 설명이 나온다.
 */
export function pitchWheel(o: { picked: PitchType[]; s5: S5; throws: Hand; onToggle: (t: PitchType) => void }): HTMLElement {
  const { picked, s5 } = o, pos = wheelLayout(o.throws), main = MAIN_FAMILY[s5]
  const bad = repertoireProblem(picked, s5), prof = bad ? null : buildRepertoire(picked, s5)
  const [lo, hi] = REPERTOIRE_SIZE[s5]
  const summary = `구종 ${picked.length}개(${lo}~${hi}개)${main ? ` · 주무기 ${FAMILY_KO[main]}` : ''}`
  const head = h('div', { className: 'wheel-head', 'aria-live': 'polite' }, summary)
  const detail = (t: PitchType): string => {
    const p = prof?.[t], isMain = !!main && PITCH_INFO[t].family === main && picked.includes(t) && p === 80
    return `${PITCH_INFO[t].nameKo} · ${FAMILY_KO[PITCH_INFO[t].family]}${p !== undefined ? ` · 숙련도 ${p}${isMain ? '(주무기)' : ''}` : ''} · ${mphText(t)} — ${TRAIT[t]}`
  }
  const px = (t: PitchType) => ({ x: CX + pos[t].x * SCALE, y: CY + pos[t].y * SCALE })
  const lines = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'wheel-lines' },
    ...PITCH_TYPES.filter(t => t !== 'four').map(t => svg('line', { x1: CX, y1: CY, x2: px(t).x, y2: px(t).y, class: picked.includes(t) ? 'on' : '' })))
  const nodes = PITCH_TYPES.map(t => {
    const on = picked.includes(t), why = toggleBlock(picked, t, s5), p = prof?.[t]
    const mainPick = on && !!main && PITCH_INFO[t].family === main
    const b = h('button', {
      type: 'button', className: `node${mainPick && p === 80 ? ' main' : ''}`, 'aria-pressed': String(on), 'aria-disabled': why ? 'true' : undefined, title: why ?? undefined,
      'aria-label': `${PITCH_INFO[t].nameKo}${p !== undefined ? ` 숙련도 ${p}` : ''}${why ? ` (${why})` : ''}`,
      style: `left:${px(t).x - R}px;top:${px(t).y - R}px`,
      onclick: () => { if (!why) o.onToggle(t) },
      onmouseenter: () => { head.textContent = why && !on ? `${detail(t)} · ${why}` : detail(t) }, onmouseleave: () => { head.textContent = summary },
      onfocus: () => { head.textContent = why && !on ? `${detail(t)} · ${why}` : detail(t) }, onblur: () => { head.textContent = summary },
    }, h('span', {}, SHORT[t]), on && p !== undefined ? h('b', {}, String(p)) : null)
    return b
  })
  return h('div', { className: 'wheel-box' }, head, h('div', { className: 'wheel', style: `width:${W}px;height:${H}px` }, lines, ...nodes))
}

import { gradeName } from '../sim/grade'
import type { PitcherStyles } from '../sim/types'
import { buildRepertoire, FAMILY_KO, MAIN_FAMILY, PITCH_INFO, PITCH_TYPES, REPERTOIRE_SIZE, type PitchType } from '../sim/repertoire'
import { svg } from './charts'
import { h } from './dom'

/**
 * 구종 방사형 선택. 포심은 위쪽, 다른 구종은 공이 꺾이는 방향에 맞춰 중앙 허브 둘레에 허브에서 같은 거리로 짧은 막대를 띄워 놓는다. 고른 구종만 가는 선으로 허브와 이어진다.
 * 세로(가라앉는 정도)는 엔진의 구종 효과(`row`)와 같은 순서이고, 좌우(팔 쪽·글러브 쪽)는 구종의 실제 성격에 맞춘 표시용 배치다. 경기 계산과는 무관하다.
 */
type S5 = NonNullable<PitcherStyles['s5']>
type Hand = 'L' | 'R'

/** 우투수 기준 방향(도). 0이 팔 쪽(오른쪽), 90이 아래, −90이 위. 이웃과 24도 이상 벌어져 있다 */
const DEG: Record<PitchType, number> = { four: -90, two: 12, change: 40, fork: 64, splitter: 88, curve: 114, slider: 144, sweeper: 168, cutter: 192 }
/** 좌투수는 좌우를 뒤집는다 */
export function wheelLayout(throws: Hand): Record<PitchType, { x: number; y: number }> {
  const flip = throws === 'L' ? -1 : 1
  return Object.fromEntries(PITCH_TYPES.map(t => { const a = DEG[t] * Math.PI / 180; return [t, { x: Math.cos(a) * flip, y: Math.sin(a) }] })) as Record<PitchType, { x: number; y: number }>
}

/** 고르는 중에도 보이는 숙련도 미리보기. 아직 주무기 계열 구종이 없으면(주무기가 있는 축) 값을 정할 수 없어 null */
export function previewProf(picked: PitchType[], s5: S5): ReturnType<typeof buildRepertoire> | null {
  const main = MAIN_FAMILY[s5]
  if (!picked.length || (main && !picked.some(t => PITCH_INFO[t].family === main))) return null
  return buildRepertoire(picked, s5)
}

/** 이 구종을 누르면 안 되는 이유(없으면 null). 처음에는 아무것도 고르지 않은 상태에서 쌓아 가므로 빼는 것은 늘 되고, 더 담을 수 없을 때만 막는다. 규칙에 맞는지는 다음으로 넘어갈 때 본다 */
export function toggleBlock(picked: PitchType[], t: PitchType, s5: S5): string | null {
  const hi = REPERTOIRE_SIZE[s5][1]
  return !picked.includes(t) && picked.length >= hi ? `구종은 최대 ${hi}개입니다. 다른 구종을 먼저 빼세요` : null
}

const SHORT: Record<PitchType, string> = { four: '포심', two: '투심', cutter: '커터', slider: '슬라이더', curve: '커브', sweeper: '스위퍼', change: '체인지업', splitter: '스플리터', fork: '포크' }

const W = 300, H = 206, CX = 150, CY = 92, RING = 64, HIT = 26, HUB = 22, BAR = 16   // 캔버스, 허브 위치, 막대 가운데까지의 거리, 누르는 칸 크기, 허브 반지름, 막대 길이(이웃 막대 사이가 27px 이상이라 눌리는 칸이 겹치지 않는다)

/**
 * 구종 휠. 가운데 원(허브)은 장식이고, 구종마다 허브에서 떨어진 짧은 막대가 있다.
 * 고른 구종의 막대는 팀 색이고 가는 선으로 허브와 이어진다. picked는 지금 고른 구종이고, 눌렀을 때 바뀔 구성은 onToggle로 알린다(막힌 구종은 부르지 않는다).
 */
export function pitchWheel(o: { picked: PitchType[]; s5: S5; throws: Hand; prof?: Partial<Record<PitchType, number>> | null; onToggle: (t: PitchType) => void }): HTMLElement {
  const { picked, s5 } = o, pos = wheelLayout(o.throws), main = MAIN_FAMILY[s5]
  const prof = o.prof ?? previewProf(picked, s5)
  const [lo, hi] = REPERTOIRE_SIZE[s5]
  const summary = [h('b', {}, `구종 ${picked.length}개`), h('small', {}, `${lo}~${hi}개${main ? ` · 주무기 ${FAMILY_KO[main]}` : ''}`)]
  const head = h('div', { className: 'wheel-head', 'aria-live': 'polite' }, ...summary)
  const hub = h('div', { className: 'wheel-hub', 'aria-hidden': 'true', style: `left:${CX - HUB}px;top:${CY - HUB}px;width:${HUB * 2}px;height:${HUB * 2}px` })   // 가운데 원은 비워 둔다
  const show = (t: PitchType, why: string | null, on: boolean) => {
    head.replaceChildren(h('b', {}, PITCH_INFO[t].nameKo),   // 구종 설명은 두지 않고 이름만 보여 준다(막힌 이유는 보인다)
      ...(why && !on ? [h('small', { className: 'why' }, why)] : []))
  }
  const reset = () => head.replaceChildren(...summary)

  // 막대의 위치: 허브에서 구종 방향으로 RING만큼 간 곳이 막대의 가운데
  const geo = (t: PitchType) => {
    const ux = pos[t].x, uy = pos[t].y, d = RING
    const at = (r: number) => ({ x: CX + ux * r, y: CY + uy * r })
    return { ux, uy, in: at(d - BAR / 2), out: at(d + BAR / 2), mid: at(d) }
  }
  const links = picked.map(t => { const g = geo(t); return svg('line', { x1: CX + g.ux * HUB, y1: CY + g.uy * HUB, x2: g.in.x, y2: g.in.y, class: 'link' }) })
  const bars = PITCH_TYPES.map(t => {
    const g = geo(t), on = picked.includes(t), blocked = !!toggleBlock(picked, t, s5)
    return svg('line', { x1: g.in.x, y1: g.in.y, x2: g.out.x, y2: g.out.y, class: `spoke${on ? ' on' : ''}${blocked && !on ? ' off' : ''}`, 'data-pitch': t })
  })
  const lines = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', class: 'wheel-lines' }, ...links, ...bars)
  const hot = (t: PitchType, v: boolean) => { for (const l of bars) if (l.getAttribute('data-pitch') === t) l.classList.toggle('hot', v) }
  const controls = PITCH_TYPES.flatMap(t => {
    const g = geo(t), on = picked.includes(t), why = toggleBlock(picked, t, s5), p = prof?.[t]
    const enter = () => { show(t, why, on); hot(t, true) }, leave = () => { reset(); hot(t, false) }
    const btn = h('button', {
      type: 'button', className: `hit${on && !!main && PITCH_INFO[t].family === main && p !== undefined && p >= 80 ? ' main' : ''}`, 'aria-pressed': String(on), 'aria-disabled': why ? 'true' : undefined,
      'aria-label': `${PITCH_INFO[t].nameKo}${p !== undefined ? ` 숙련도 ${gradeName(p)}` : ''}${why ? ` (${why})` : ''}`, title: PITCH_INFO[t].nameKo,
      style: `left:${g.mid.x - HIT / 2}px;top:${g.mid.y - HIT / 2}px`,
      onclick: () => { if (!why) o.onToggle(t) }, onmouseenter: enter, onmouseleave: leave, onfocus: enter, onblur: leave,
    })
    // 이름표는 막대 바깥 끝에서 같은 방향으로 조금 더 간 곳에 놓는다
    const side = g.ux < -0.3 ? 'tl' : g.ux > 0.3 ? 'tr' : g.uy < 0 ? 'tt' : 'tb'
    const tag = h('span', { className: `tag ${side}${on ? ' on' : ''}${why && !on ? ' off' : ''}`, style: `left:${g.out.x + g.ux * 7}px;top:${g.out.y + g.uy * 7}px`, 'aria-hidden': 'true' }, SHORT[t])
    return [tag, btn]
  })
  const chosen = picked.length ? h('div', { className: 'wheel-picked' }, ...picked.map(t => h('span', {}, `${SHORT[t]}${prof?.[t] !== undefined ? ` ${gradeName(prof[t]!)}` : ''}`))) : null
  return h('div', { className: 'wheel-box' }, head, h('div', { className: 'wheel', style: `width:${W}px;height:${H}px` }, lines, hub, ...controls), chosen)
}

import { createRng } from '../../sim/rng'
import { agentCandidates } from '../../career/agents'
import { BATTER_STYLES, PITCHER_STYLES, type StyleEffect } from '../../sim/styles'
import { entryFor } from '../../career/draft'
import { CAREER_STYLES } from '../../career/style'
import { createMyPlayer, type MyPlayerInput } from '../../career/generate'
import { POSITION_KO } from '../../career/rules'
import { createWorld, myRng, startLevel, type CareerStyle } from '../../career/world'
import { LEVEL_NAME_KO, NATIONALITY_WEIGHTS, type Nationality } from '../../data/teams'
import type { Position } from '../../sim/types'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { dropdown } from '../dropdown'
import { AXIS5_KO, AXIS_KO, formatEntry, NATIONALITY_KO, ratingLabel } from '../format'

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
type Draft = { seed: number; step: number; input: MyPlayerInput }
const STEPS = ['기본 정보', '포지션·스타일', '능력치', '에이전트·확인']

/** 첫 단계에서 다음으로 넘어가지 못하는 이유. 규칙은 createMyPlayer의 것을 그대로 쓴다. */
export function basicsError(input: MyPlayerInput): string | null {
  if (!input.name.trim()) return '이름을 입력하세요'
  // 투구 스타일은 이 단계에서 고르지 않으니 타자로 검사한다
  try { createMyPlayer(myRng(0), { ...input, position: 'DH' }, 'ROK'); return null }
  catch (e) { return e instanceof Error ? e.message : '입력을 확인하세요' }
}
let draft: Draft | null = null

const POSITIONS: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH']

function fresh(): Draft {
  return { seed: seed(), step: 0, input: {
    name: '', position: 'SS', nationality: 'KOR', age: 19, heightCm: 180, weightKg: 80, bats: 'R', throws: 'R',
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm', s5: 'balanced' }, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5: 'fastball' }, careerStyle: 'grinder',
  } }
}

export function renderCreate(ctx: Ctx): HTMLElement {
  const d = (draft ??= fresh())
  const i = d.input
  const isP = i.position === 'P'
  const set = (patch: Partial<MyPlayerInput>) => { Object.assign(i, patch); ctx.refresh() }
  const field = (label: string, control: HTMLElement) => h('label', { className: 'field' }, h('span', {}, label), control)
  // 입력 칸을 벗어날 때 화면 전체를 다시 그리면 그 순간 누른 버튼이 사라져 클릭이 무시된다: 값만 담는다
  const num = (key: 'age' | 'heightCm' | 'weightKg', min: number, max: number) =>
    h('input', { type: 'number', min, max, value: i[key], onchange: (e: Event) => { i[key] = Number((e.target as HTMLInputElement).value) } })
  const select = (opts: [string, string][], value: string, on: (v: string) => void) =>
    h('select', { value, onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, ...opts.map(([v, t]) => h('option', { value: v }, t)))

  const styleTable = (isP ? PITCHER_STYLES : BATTER_STYLES) as Record<'s1' | 's2' | 's3' | 's5', Record<string, StyleEffect>>
  const cur = (isP ? i.pitchStyles! : i.batStyles) as Record<'s1' | 's2' | 's3' | 's5', string>
  const axisField = (axis: 's1' | 's2' | 's3' | 's5', label: string) => h('div', { className: 'field' },
    h('span', {}, label),
    dropdown(label, Object.entries(styleTable[axis]).map(([k, v]) => ({ value: k, label: v.nameKo, desc: v.descKo })), cur[axis], v => {
      if (isP) i.pitchStyles = { ...i.pitchStyles!, [axis]: v } as never
      else i.batStyles = { ...i.batStyles, [axis]: v } as never
      ctx.refresh()
    }))
  const styles = (['s1', 's2', 's3'] as const).map(axis => axisField(axis, AXIS_KO[axis]))
  styles.push(h('div', { className: 'field' }, h('span', {}, AXIS_KO.s4),
    dropdown(AXIS_KO.s4, Object.entries(CAREER_STYLES).map(([k, v]) => ({ value: k, label: v.nameKo, desc: v.descKo })), i.careerStyle!, v => set({ careerStyle: v as CareerStyle }))))
  styles.push(axisField('s5', AXIS5_KO[isP ? 'pitch' : 'bat']))

  const level = startLevel(i.age)
  const player = () => createMyPlayer(myRng(d.seed), { ...i, name: i.name.trim() || '이름' }, level)
  const entryLines = () => {
    const p = player()
    return [h('p', {}, `시작 레벨: ${LEVEL_NAME_KO[level as 'ROK'] ?? '메이저리그'}`), h('p', {}, `예상 입단: ${formatEntry(entryFor(p, level))}`)]
  }
  const positionKo = isP ? '투수' : POSITION_KO[i.position as Exclude<Position, 'P'>]

  const body = (): (Node | null)[] => {
    if (d.step === 0) return [
      field('이름', h('input', { type: 'text', maxLength: 30, value: i.name, placeholder: '예: Jake Smith', oninput: (e: Event) => { i.name = (e.target as HTMLInputElement).value } })),
      field('국적', select((Object.keys(NATIONALITY_WEIGHTS) as Nationality[]).map(n => [n, NATIONALITY_KO[n]]), i.nationality, v => set({ nationality: v as Nationality }))),
      field('나이', num('age', 16, 40)), field('키(cm)', num('heightCm', 150, 220)), field('몸무게(kg)', num('weightKg', 45, 170)),
    ]
    if (d.step === 1) return [
      field('포지션', select(POSITIONS.map(p => [p, p === 'P' ? '투수' : POSITION_KO[p]]), i.position, v => set({ position: v as Position }))),
      field('타석', select([['R', '우타'], ['L', '좌타'], ['S', '양타']], i.bats, v => set({ bats: v as 'L' | 'R' | 'S' }))),
      field('투구', select([['R', '우투'], ['L', '좌투']], i.throws, v => set({ throws: v as 'L' | 'R' }))),
      h('h3', {}, isP ? '투구 스타일' : '타격 스타일'), ...styles,
    ]
    if (d.step === 2) {
      const p = player()
      return [...entryLines(),
        table(['능력치', '값'], (isP ? Object.entries(p.pitch!) : Object.entries(p.bat)).map(([k, v]) => [ratingLabel(k as never), v])),
        h('div', { className: 'row' }, h('button', { className: 'secondary', onclick: () => { d.seed = seed(); ctx.refresh() } }, '능력치 다시 뽑기'))]
    }
    return [
      field('에이전트', select(agentCandidates(d.seed).map((a, n) => [String(n), `${a.name} · 수수료 ${a.feePct}% · 평가 정확도 ${['하', '중', '상'][n]}`]), String(i.agentIndex ?? 1), v => set({ agentIndex: Number(v) as 0 | 1 | 2 }))),
      h('h3', {}, '내 선수'),
      h('p', {}, `${i.name.trim()} · ${NATIONALITY_KO[i.nationality]} · ${i.age}세 · ${positionKo}`),
      ...entryLines(),
    ]
  }

  const go = (step: number) => { d.step = step; ctx.say('') }
  const next = () => {
    const why = d.step === 0 ? basicsError(i) : null
    if (why) return ctx.say(why)
    go(d.step + 1)
  }
  const start = () => {
    try { ctx.setWorld(createWorld({ seed: d.seed, me: { ...i, name: i.name.trim() } })); draft = null; ctx.go('day') }
    catch (e) { ctx.say(e instanceof Error ? e.message : '선수를 만들 수 없습니다') }
  }

  return h('main', {},
    h('h2', {}, '선수 만들기'),
    h('ol', { className: 'steps' }, ...STEPS.map((label, n) => h('li', { 'aria-current': n === d.step ? 'step' : undefined }, `${n + 1}. ${label}`))),
    ...body(),
    h('div', { className: 'row' },
      d.step > 0 ? h('button', { onclick: () => go(d.step - 1) }, '이전') : null,
      d.step < STEPS.length - 1 ? h('button', { className: 'primary', onclick: next }, '다음')
        : h('button', { className: 'primary', onclick: start }, '이 선수로 시작'),
      h('button', { onclick: () => { draft = null; ctx.go('start') } }, '취소')))
}

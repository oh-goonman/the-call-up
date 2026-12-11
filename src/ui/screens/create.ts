import { createRng } from '../../sim/rng'
import { agentCandidates } from '../../career/agents'
import { BATTER_STYLES, PITCHER_STYLES } from '../../sim/styles'
import { entryFor } from '../../career/draft'
import { createMyPlayer, type MyPlayerInput } from '../../career/generate'
import { POSITION_KO } from '../../career/rules'
import { createWorld, myRng, startLevel } from '../../career/world'
import { LEVEL_NAME_KO, NATIONALITY_WEIGHTS, type Nationality } from '../../data/teams'
import type { Position } from '../../sim/types'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { AXIS_KO, formatEntry, NATIONALITY_KO, ratingLabel } from '../format'

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
type Draft = { seed: number; input: MyPlayerInput }
let draft: Draft | null = null

const POSITIONS: Position[] = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH']

function fresh(): Draft {
  return { seed: seed(), input: {
    name: '', position: 'SS', nationality: 'KOR', age: 19, heightCm: 180, weightKg: 80, bats: 'R', throws: 'R',
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm' }, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' },
  } }
}

export function renderCreate(ctx: Ctx): HTMLElement {
  const d = (draft ??= fresh())
  const i = d.input
  const isP = i.position === 'P'
  const set = (patch: Partial<MyPlayerInput>) => { Object.assign(i, patch); ctx.refresh() }
  const field = (label: string, control: HTMLElement) => h('label', { className: 'field' }, h('span', {}, label), control)
  // 입력 칸을 벗어날 때 화면 전체를 다시 그리면 그 순간 누른 버튼이 사라져 클릭이 무시된다: 미리보기만 갱신한다
  const num = (key: 'age' | 'heightCm' | 'weightKg', min: number, max: number) =>
    h('input', { type: 'number', min, max, value: i[key], onchange: (e: Event) => { i[key] = Number((e.target as HTMLInputElement).value); previewBox.replaceChildren(buildPreview()) } })
  const select = (opts: [string, string][], value: string, on: (v: string) => void) =>
    h('select', { value, onchange: (e: Event) => on((e.target as HTMLSelectElement).value) }, ...opts.map(([v, t]) => h('option', { value: v }, t)))

  const styleTable = (isP ? PITCHER_STYLES : BATTER_STYLES) as Record<'s1' | 's2' | 's3', Record<string, { nameKo: string; originalKo: string }>>
  const cur = (isP ? i.pitchStyles! : i.batStyles) as Record<'s1' | 's2' | 's3', string>
  const styles = (['s1', 's2', 's3'] as const).map(axis => h('div', { className: 'field' },
    h('span', {}, AXIS_KO[axis]),
    select(Object.entries(styleTable[axis]).map(([k, v]) => [k, `${v.nameKo} (${v.originalKo})`]), cur[axis], v => {
      if (isP) i.pitchStyles = { ...i.pitchStyles!, [axis]: v } as never
      else i.batStyles = { ...i.batStyles, [axis]: v } as never
      ctx.refresh()
    })))

  const buildPreview = (): HTMLElement => {
  try {
    const p = createMyPlayer(myRng(d.seed), { ...i, name: i.name.trim() || '이름' }, startLevel(i.age))
    const entries = isP ? Object.entries(p.pitch!) : Object.entries(p.bat)
    return h('div', {}, h('p', {}, `시작 레벨: ${LEVEL_NAME_KO[startLevel(i.age) as 'ROK'] ?? '메이저리그'}`),
      h('p', {}, `예상 입단: ${formatEntry(entryFor(p, startLevel(i.age)))}`),
      table(['능력치', '값'], entries.map(([k, v]) => [ratingLabel(k as never), v])))
  } catch (e) { return h('p', { className: 'error' }, e instanceof Error ? e.message : '입력을 확인하세요') }
  }
  const previewBox = h('div', {}, buildPreview())

  return h('main', {},
    h('h2', {}, '선수 만들기'),
    h('div', { className: 'cols' }, h('div', {},
    field('이름', h('input', { type: 'text', maxLength: 30, value: i.name, placeholder: '예: Jake Smith', oninput: (e: Event) => { i.name = (e.target as HTMLInputElement).value } })),
    field('포지션', select(POSITIONS.map(p => [p, p === 'P' ? '투수' : POSITION_KO[p]]), i.position, v => set({ position: v as Position }))),
    field('국적', select((Object.keys(NATIONALITY_WEIGHTS) as Nationality[]).map(n => [n, NATIONALITY_KO[n]]), i.nationality, v => set({ nationality: v as Nationality }))),
    field('나이', num('age', 16, 40)), field('키(cm)', num('heightCm', 150, 220)), field('몸무게(kg)', num('weightKg', 45, 170)),
    field('타석', select([['R', '우타'], ['L', '좌타'], ['S', '양타']], i.bats, v => set({ bats: v as 'L' | 'R' | 'S' }))),
    field('투구', select([['R', '우투'], ['L', '좌투']], i.throws, v => set({ throws: v as 'L' | 'R' }))),
    field('에이전트', select(agentCandidates(d.seed).map((a, n) => [String(n), `${a.name} · 수수료 ${a.feePct}% · 평가 정확도 ${['하', '중', '상'][n]}`]), String(i.agentIndex ?? 1), v => set({ agentIndex: Number(v) as 0 | 1 | 2 }))),
    h('h3', {}, isP ? '투구 스타일' : '타격 스타일'), ...styles,
    ), h('div', {},
    h('h3', {}, '시작 능력치 미리보기'), previewBox)),
    h('div', { className: 'row' },
      h('button', { className: 'primary', onclick: () => {
        if (!i.name.trim()) return ctx.say('이름을 입력하세요')
        try { ctx.setWorld(createWorld({ seed: d.seed, me: { ...i, name: i.name.trim() } })); draft = null; ctx.go('day') }
        catch (e) { ctx.say(e instanceof Error ? e.message : '선수를 만들 수 없습니다') }
      } }, '이 선수로 시작'),
      h('button', { onclick: () => { d.seed = seed(); ctx.refresh() } }, '능력치 다시 뽑기'),
      h('button', { onclick: () => { draft = null; ctx.go('start') } }, '취소')))
}

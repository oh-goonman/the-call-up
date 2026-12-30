import { pitchWheel } from '../pitch-wheel'
import { createGuideBox } from '../create-guide'
import { NATIONALITY_KO } from '../../data/teams'
import { DEFAULT_PITCHES, FAMILY_KO, MAIN_FAMILY, PITCH_INFO, REPERTOIRE_SIZE, repertoireOf, repertoireProblem, type PitchType } from '../../sim/repertoire'
import { BATTER_STYLES, choices, PITCHER_STYLES, type StyleEffect } from '../../sim/styles'
import { entryFor } from '../../career/draft'
import { createCareer } from '../../career/late-entry'
import { entryOffers, type Offer } from '../../career/offers'
import { competitionLine } from '../competition-line'
import { radarChart } from '../radar'
import { MENTAL_STYLES } from '../../career/style'
import { createMyPlayer, FIELD_POSITIONS, myPositions, type MyPlayerInput } from '../../career/generate'
import { defaultBonus, farFrom, pitchPlan, pitchProblem, pitchProf, posPlan, posProblem, posSkillOf } from '../../career/allocation'
import { gradeName } from '../../sim/grade'
import { allocationPanel } from '../allocation-panel'
import { fieldPicker } from '../field-picker'
import { MINOR_FA_SEASONS, POSITION_KO, POSTING_MEAN, POSTING_MIN_AGE, posKo } from '../../career/rules'
import { myRng, startLevel, type CareerStyle } from '../../career/world'
import { LEVEL_NAME_KO, CREATABLE_NATIONS, TEAMS, type Nationality, teamById } from '../../data/teams'
import type { FieldPosition, Position } from '../../sim/types'
import { clearArchives, freeSlot, useSlot } from '../../save'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { leagueEmblem, TEAM_ACCENT, TEAM_COLOR } from '../emblem'
import { leagueById, OVERSEAS_LEAGUES, OVERSEAS_NATIONS, type LeagueId } from '../../data/leagues'
import { introNav, navStep } from '../shell'
import { dropdown } from '../dropdown'
import { ARM_DESC, ARM_KO, ARM_SLOTS, type ArmSlot } from '../../sim/arm-slot'
import { stepper } from '../stepper'
import { AXIS5_KO, AXIS_KO, formatEntry, formatSalary, ratingLabel } from '../format'
import { aimsFor, GOAL_NAME, type Goal } from '../../career/goal'

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
type Draft = { seed: number; step: number; input: MyPlayerInput; /** 포지션을 골랐는가(처음에는 아무것도 고르지 않은 상태) */ posChosen: boolean; teamId?: string; offers?: { key: string; list: Offer[] } }
const STEPS = ['기본 정보', '포지션·스타일', '능력치', '확인·입단 제안']

/** 투수는 구종을 5축 규칙에 맞게 골라야 다음으로 넘어간다(처음에는 아무것도 고르지 않은 상태다). 타자는 null */
export function pitchError(input: MyPlayerInput): string | null {
  if (input.position !== 'P') return null
  const s5 = (input.pitchStyles?.s5 ?? 'fastball') as keyof typeof DEFAULT_PITCHES
  return repertoireProblem(input.pitches ?? [], s5)
}

/** 배분판에서 손대지 않은 스타일 추가 포인트를 기본 자리에 붙인 입력 */
export function filled(input: MyPlayerInput): MyPlayerInput {
  if (input.bonusOn) return input
  const bonusOn = input.position === 'P'
    ? defaultBonus(pitchPlan(input.pitches ?? [], input.pitchStyles?.s5 ?? 'fastball', input.pitchPoints))
    : defaultBonus(posPlan(myPositions(input.position, input.extraPositions), input.batStyles.s5, input.posPoints))
  return { ...input, bonusOn }
}
/** 배분이 덜 됐거나 규칙에 어긋나면 이유 */
export function allocationError(input: MyPlayerInput): string | null {
  if (input.position === 'P') return pitchProblem(pitchPlan(input.pitches ?? [], input.pitchStyles?.s5 ?? 'fastball', input.pitchPoints))
  const positions = myPositions(input.position, input.extraPositions)
  return posProblem(positions, posPlan(positions, input.batStyles.s5, input.posPoints))
}

/** 첫 단계에서 다음으로 넘어가지 못하는 이유. 규칙은 createMyPlayer의 것을 그대로 쓴다. */
export function basicsError(input: MyPlayerInput): string | null {
  if (!input.name.trim()) return '이름을 입력하세요'
  // 투구 스타일은 이 단계에서 고르지 않으니 타자로 검사한다
  try { createMyPlayer(myRng(0), { ...input, position: 'DH' }, 'ROK'); return null }
  catch (e) { return e instanceof Error ? e.message : '입력을 확인하세요' }
}
let draft: Draft | null = null
/** 선수 만들기 안내를 펼쳐 두는가. 새로 만들기를 시작할 때 다시 연다 */
let guideOpen = true

function fresh(): Draft {
  return { seed: seed(), step: 0, posChosen: false, input: {
    name: '', position: 'SS', nationality: 'KOR', age: 19, heightCm: 180, weightKg: 80, bats: 'R', throws: 'R',
    aim: 'SS',
    batStyles: { s1: 'contact', s2: 'speed', s3: 'calm', s5: 'balanced' }, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5: 'fastball' }, careerStyle: 'steady',
  } }
}

export function renderCreate(ctx: Ctx): HTMLElement[] {
  if (!draft) guideOpen = true // 새로 만들기를 시작하면 안내를 다시 연다
  const d = (draft ??= fresh())
  const i = d.input
  const isP = d.posChosen && i.position === 'P'
  const set = (patch: Partial<MyPlayerInput>) => { Object.assign(i, patch); ctx.refresh() }
  // label로 감싸면 글자만 눌러도 목록의 첫 버튼이 눌린다. 이름은 각 칸의 aria-label이 준다
  const field = (label: string, control: HTMLElement) => h('div', { className: 'field' }, h('span', {}, label), control)
  // 입력 칸을 벗어날 때 화면 전체를 다시 그리면 그 순간 누른 버튼이 사라져 클릭이 무시된다: 값만 담는다
  const num = (key: 'age' | 'heightCm' | 'weightKg', label: string, min: number, max: number) =>
    field(label, stepper(label, i[key], { min, max }, v => { i[key] = Number(v) }))
  const select = (label: string, opts: [string, string][], value: string, on: (v: string) => void) =>
    field(label, dropdown(label, opts.map(([v, t]) => ({ value: v, label: t })), value, on))

  const styleTable = (isP ? PITCHER_STYLES : BATTER_STYLES) as Record<'s1' | 's2' | 's3' | 's5', Record<string, StyleEffect>>
  const cur = (isP ? i.pitchStyles! : i.batStyles) as Record<'s1' | 's2' | 's3' | 's5', string>
  const axisField = (axis: 's1' | 's2' | 's3' | 's5', label: string) => field(label,
    dropdown(label, choices(styleTable[axis]).map(k => ({ value: k, label: styleTable[axis][k].nameKo, desc: styleTable[axis][k].descKo })), cur[axis], v => {
      if (axis === 's5') { i.posPoints = i.pitchPoints = undefined } // 배분은 구성·스타일이 바뀌면 기본값부터
      if (isP) { i.pitchStyles = { ...i.pitchStyles!, [axis]: v } as never; if (axis === 's5') i.pitches = undefined } // 구종 구성은 5축이 바뀌면 처음부터(아무것도 고르지 않은 상태)
      else i.batStyles = { ...i.batStyles, [axis]: v } as never
      ctx.refresh()
    }))
  const styles = (['s1', 's2', 's3'] as const).map(axis => axisField(axis, AXIS_KO[axis]))
  styles.push(field(AXIS_KO.s4,
    dropdown(AXIS_KO.s4, Object.entries(MENTAL_STYLES).map(([k, v]) => ({ value: k, label: v.nameKo, desc: v.descKo })), i.careerStyle!, v => set({ careerStyle: v as CareerStyle }))))
  styles.push(axisField('s5', AXIS5_KO[isP ? 'pitch' : 'bat']))

  const s5 = (i.pitchStyles?.s5 ?? 'fastball') as keyof typeof DEFAULT_PITCHES
  const picked = (): PitchType[] => i.pitches ?? []   // 처음에는 아무것도 고르지 않은 상태
  /** 지금 배분대로의 구종 숙련도. 구성이 규칙에 맞기 전에는 없다 */
  const pitchValues = () => {
    if (pitchError(i)) return null
    return pitchProf(pitchPlan(picked(), s5, i.pitchPoints, filled(i).bonusOn), picked())
  }
  const pitchPicker = () => {
    return [h('h3', {}, '구종'), h('p', {}, `${REPERTOIRE_SIZE[s5][0]}~${REPERTOIRE_SIZE[s5][1]}개 · 패스트볼 계열 하나 이상${MAIN_FAMILY[s5] ? ` · 주무기(${FAMILY_KO[MAIN_FAMILY[s5]!]})` : ''}`),
      pitchWheel({ picked: picked(), s5, throws: i.throws, prof: pitchValues(), onToggle: t => set({ pitches: picked().includes(t) ? picked().filter(x => x !== t) : [...picked(), t], pitchPoints: undefined }) }),
      ...(pitchError(i) ? [] : [allocationPanel({ title: '숙련도 배분', plan: pitchPlan(picked(), s5, i.pitchPoints, filled(i).bonusOn),
        rows: picked().map(t => ({ key: t, label: PITCH_INFO[t].nameKo, value: pitchValues()![t]!, ...(t in pitchPlan(picked(), s5).fixed && { note: '고정' }) })),
        onPoints: v => set({ pitchPoints: v }), onReset: () => set({ pitchPoints: undefined }) })])]
  }
  // 포지션은 야구장 그림에서 모두 고른다: 처음 고른 자리가 주 포지션, 나머지는 추가 포지션(숙련도를 나눈다)
  const chosen = () => (d.posChosen ? myPositions(i.position, i.extraPositions) : [])
  // 배분이 덜 끝난 동안에도 화면은 지금 값을 보인다(규칙 검사는 다음으로 넘어갈 때)
  const posValues = () => {
    if (!d.posChosen || i.position === 'P') return null
    const plan = posPlan(chosen(), i.batStyles.s5, i.posPoints, filled(i).bonusOn)
    return Object.fromEntries(plan.keys.map(k => [k, posSkillOf(i.position, plan, k)])) as Partial<Record<FieldPosition, number>>
  }
  const positionPanel = () => {
    if (!d.posChosen || i.position === 'P') return null
    const plan = posPlan(chosen(), i.batStyles.s5, i.posPoints, filled(i).bonusOn)
    if (!plan.keys.length) return null
    return allocationPanel({ title: '숙련도 배분', plan, main: i.position === 'DH' ? undefined : i.position as FieldPosition,
      rows: plan.keys.map(k => {
        const far = k !== i.position && farFrom(i.position, k)
        return { key: k, label: posKo(k), value: posSkillOf(i.position, plan, k), far, note: k === i.position ? '주 포지션' : far ? '먼 자리 · 한 등급 아래' : '추가 포지션' }
      }),
      onPoints: v => set({ posPoints: v }), onReset: () => set({ posPoints: undefined }) })
  }
  const positionPicker = () => fieldPicker({ selected: chosen(), skills: posValues() ?? undefined, onChange: next => {
    i.posPoints = undefined
    const [main, ...rest] = next
    d.posChosen = !!main
    if (!main) return set({ extraPositions: [] })
    set({ position: main, extraPositions: rest as FieldPosition[], ...(main !== i.position && { aim: aimsFor(main)[0] }) })
  } })
  const level = startLevel(i.age)
  const player = () => createMyPlayer(myRng(d.seed), { ...filled(i), name: i.name.trim() || '이름' }, level)
  const entryLines = () => {
    const p = player()
    if (i.route) return [...(i.route === 'overseas' && i.league ? [h('p', {}, '출신 리그: ', leagueEmblem(i.league), `${leagueById(i.league)!.short} (${leagueById(i.league)!.country})`)] : []),
      h('p', {}, '시작 레벨: 구단 제안에 따라 메이저리그 또는 트리플A'), h('p', {}, `예상 입단: ${i.route === 'overseas' ? '해외 리그 출신 자유계약' : '포스팅'} · 마지막 단계에서 구단 제안 중 선택`)]
    const e = entryFor(p, level)
    const how = e.kind === 'draft' ? `${formatEntry(e)} · 7월 드래프트 뒤에 합류` : `${e.kind === 'intl' ? '국제 계약' : '마이너 계약'} · ${MINOR_FA_SEASONS}시즌 · 마지막 단계에서 구단 제안 중 선택`
    return [h('p', {}, `시작 레벨: ${LEVEL_NAME_KO[level as 'ROK'] ?? '메이저리그'}`), h('p', {}, `예상 입단: ${how}`)]
  }
  // 리그를 만들어 봐야 알 수 있어 입력이 바뀔 때만 다시 계산한다
  const offers = (): Offer[] => {
    const key = JSON.stringify(i)
    if (d.offers?.key !== key) d.offers = { key, list: entryOffers({ seed: d.seed, me: { ...filled(i), name: i.name.trim() } }) }
    return d.offers.list
  }
  const offerCards = () => {
    const list = offers()
    if (!list.length) return []
    // 구단을 고르면 화면 색이 그 구단 색이 된다
    if (list.some(o => o.teamId === d.teamId)) for (const [k, v] of [['--team', TEAM_COLOR], ['--accent', TEAM_ACCENT]] as const) globalThis.document?.documentElement.style.setProperty(k, v[d.teamId!])
    return [h('h3', {}, list.some(o => o.teamId === d.teamId) ? '입단 제안' : '입단 제안 · 입단할 구단을 고르세요'), h('div', { className: 'offers' }, ...list.map(o =>
      h('button', { 'aria-pressed': String(o.teamId === d.teamId), onclick: () => { d.teamId = o.teamId; ctx.say('') } },
        h('strong', {}, teamById(o.teamId).nameKo),
        h('span', {}, o.level === 'MLB' ? `${o.years}년 · 연 ${formatSalary(o.salaryK!)}` : o.bonusK ? `계약금 ${formatSalary(o.bonusK)}` : '계약금 없음'),
        h('span', {}, `메이저 전력 ${o.rank}위 / ${TEAMS.length}팀`),
        h('span', {}, !o.level ? '' : o.level === 'MLB' ? '메이저 계약' : `마이너 계약 (트리플A) · ${MINOR_FA_SEASONS}시즌`), // 국제 계약은 빈 칸. 맨 뒤라 벌어지지 않는다
        h('span', {}, `타선 종합 ${o.bat} · 투수진 종합 ${o.arm}`),
        o.competition ? competitionLine(o.competition, o.level ?? level, isP) : null)))]
  }
  const positionKo = isP ? '투수' : POSITION_KO[i.position as Exclude<Position, 'P'>]

  const body = (): (Node | null)[] => {
    if (d.step === 0) return [
      field('이름', h('input', { type: 'text', maxLength: 30, 'aria-label': '이름', value: i.name, placeholder: '이름을 입력하세요',
        oninput: (e: Event) => { const el = e.target as HTMLInputElement; i.name = el.value; el.removeAttribute('aria-invalid') } })),
      select('국적', CREATABLE_NATIONS.map(n => [n, NATIONALITY_KO[n]]), i.nationality, v => set({ nationality: v as Nationality,
        ...((i.route === 'posting' ? !POSTING_MEAN[v as Nationality] : i.route === 'overseas' && !OVERSEAS_NATIONS.includes(v as Nationality)) && { route: undefined, league: undefined }) })),
      POSTING_MEAN[i.nationality] ? select('진출 경로', [['', '아마추어 직행'], ['posting', '포스팅']], i.route ?? '',
        v => set(v ? { route: 'posting', age: Math.max(i.age, POSTING_MIN_AGE) } : { route: undefined })) : null,
      // 포스팅이 없는 나라: 해외 리그를 거쳐 자유계약으로 올 수 있다
      OVERSEAS_NATIONS.includes(i.nationality) ? select('진출 경로', [['', i.age >= POSTING_MIN_AGE ? '무소속 자유계약' : '아마추어 직행'], ['overseas', '해외 리그 출신 자유계약']], i.route ?? '',
        v => set(v ? { route: 'overseas', league: i.league ?? OVERSEAS_LEAGUES[0], age: Math.max(i.age, POSTING_MIN_AGE) } : { route: undefined, league: undefined })) : null,
      i.route === 'overseas' ? select('출신 리그', OVERSEAS_LEAGUES.map(id => [id, `${leagueById(id)!.short} (${leagueById(id)!.country})`]), i.league ?? OVERSEAS_LEAGUES[0],
        v => set({ league: v as LeagueId })) : null,
      num('age', '나이', i.route ? POSTING_MIN_AGE : 16, 40), num('heightCm', '키(cm)', 150, 220), num('weightKg', '몸무게(kg)', 45, 170),
    ]
    if (d.step === 1) return [h('div', { className: 'create-split cols3' }, h('div', {}, ...[
      h('h3', {}, '포지션'),
      positionPicker(),
      select('타석', [['R', '우타'], ['L', '좌타'], ['S', '양타']], i.bats, v => set({ bats: v as 'L' | 'R' | 'S' })),
      select('투구', [['R', '우투'], ['L', '좌투']], i.throws, v => set({ throws: v as 'L' | 'R' })),
      isP ? field('투구폼', dropdown('투구폼', ARM_SLOTS.map(s => ({ value: s, label: ARM_KO[s], desc: ARM_DESC[s] })), i.armSlot ?? 'three', v => set({ armSlot: v as ArmSlot }))) : null,
      d.posChosen && aimsFor(i.position).length > 1 ? select('육성 지망', aimsFor(i.position).map(g => [g, GOAL_NAME[g]]), i.aim!, v => set({ aim: v as Goal })) : null,
    ]), h('div', { className: 'create-side' }, h('h3', {}, isP ? '투구 스타일' : '타격 스타일'), ...styles),
    // 맨 오른쪽 열은 숙련도: 투수는 구종, 타자는 포지션
    h('div', { className: 'create-side create-prof' }, ...(isP ? pitchPicker() : [positionPanel()])), buttons())]
    if (d.step === 2) {
      const p = player()
      return [...entryLines(),
        radarChart({ title: '시작 능력치', axes: (isP ? Object.entries(p.pitch!) : Object.entries(p.bat)).map(([k, v]) => ({ label: ratingLabel(k as never), value: v })) }),
        ...(isP ? [h('p', {}, `투구폼: ${ARM_KO[p.armSlot ?? 'three']}`), h('h3', {}, '구종'), table(['구종', '숙련도'], Object.entries(repertoireOf(p)).map(([t, v]) => [PITCH_INFO[t as PitchType].nameKo, gradeName(v)]))]
          : [h('h3', {}, '포지션 숙련도'), table(['포지션', '숙련도'], FIELD_POSITIONS.filter(x => (p.posSkill?.[x] ?? 0) > 0).map(x => [posKo(x), gradeName(p.posSkill![x])]))])]
    }
    return [
      h('h3', {}, '내 선수'),
      h('p', {}, `${i.name.trim()} · ${NATIONALITY_KO[i.nationality]} · ${i.route === 'posting' ? '포스팅 · ' : i.route === 'overseas' ? `${leagueById(i.league!)!.short} 출신 · ` : ''}${i.age}세 · ${positionKo} · ${GOAL_NAME[i.aim!]} 지망`),
      ...entryLines(),
      ...offerCards(),
    ]
  }

  const go = (step: number) => { d.step = step; ctx.say('') }
  const next = () => {
    const why = d.step === 0 ? basicsError(i) : d.step === 1 ? (d.posChosen ? pitchError(i) ?? allocationError(i) : '포지션을 고르세요') : null
    if (why) {
      // 빈 이름은 그 칸에만 알린다. 나머지 오류는 아래 문구로 보인다
      ctx.say(i.name.trim() ? why : '')
      const name = document.querySelector<HTMLInputElement>('main.create input[type=text]')
      if (name && !i.name.trim()) { name.setAttribute('aria-invalid', 'true'); name.focus() }
      return
    }
    go(d.step + 1)
  }
  // 드래프트는 7월까지의 리그를 진행해야 해서 시간이 걸린다. 실패하면 run이 문구를 보인다
  const start = async () => {
    let made = false
    await ctx.run(async () => {
      const list = offers()
      if (list.length && !list.some(o => o.teamId === d.teamId)) throw new Error('입단할 구단을 고르세요')
      const w = await createCareer({ seed: d.seed, me: { ...filled(i), name: i.name.trim() }, teamId: list.length ? d.teamId : undefined })
      w.me.debut = true; w.me.tour = true; const slot = freeSlot(ctx.store); await clearArchives(ctx.store, slot); useSlot(ctx.store, slot); ctx.setWorld(w); made = true
    })
    if (made) { draft = null; ctx.go('day') } // 처리 중에는 go가 무시된다
  }

  // 2단계에서는 버튼 줄도 격자 안에 둔다: 숙련도 열이 길어져도 왼쪽 열 바로 아래에 있게(index.html)
  function buttons() {
    return h('div', { className: 'row' },
      d.step > 0 ? h('button', { onclick: () => go(d.step - 1) }, '이전') : null,
      d.step < STEPS.length - 1 ? h('button', { className: 'primary', onclick: next }, '다음')
        : h('button', { className: 'primary', onclick: start }, '이 선수로 시작'),
      h('button', { onclick: () => { draft = null; ctx.go('start') } }, '취소'),
      guideOpen ? null : h('button', { onclick: () => { guideOpen = true; ctx.refresh() } }, '안내'))
  }

  return [introNav(...STEPS.map((label, n) => navStep(`${n + 1}. ${label}`, n === d.step))), ...(guideOpen ? [createGuideBox(d.step, () => { guideOpen = false; ctx.refresh() })] : []),
    h('main', { className: `intro create${d.step === 1 ? ' wide' : ''}` },
    d.step === 0 ? h('h3', {}, '기본 정보') : d.step === 2 ? h('h3', {}, '능력치') : null,
    ...body(),
    d.step === 1 ? null : buttons())]
}

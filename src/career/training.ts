import { trainMult } from './coach-effect'
import { rehabPlan } from './rehab-program'
import { fromRole } from './news'
import { absDay } from './form'
import { fillPractice, switchPosition } from './positions'
import { recoveryMult, WEAR, wearOf } from './wear'
import { FIELD_POSITIONS } from './generate'
import { ELIGIBLE_SKILL, type FieldPosition, type Player } from '../sim/types'
import { pruneLearning } from './pitch-offer'
import { AUTO_GAME_FATIGUE, AUTO_REST_FATIGUE, FOCUS_EXP, POSITION_KO, TRAIN_PITCH_GAIN, TRAIN_SKILL_GAIN, trainTaper } from './rules'
import { PITCH_INFO, repertoireOf, type PitchFamily, type PitchType } from '../sim/repertoire'
import { myPlayer, addNews, clubKey, type Boost, type MyAction, type Rating, type World } from './world'
import { clamp } from '../util'

const BAT_KEYS: Rating[] = ['contact', 'power', 'eye', 'speed', 'fielding', 'arm']
const PITCH_KEYS: Rating[] = ['velocity', 'stuff', 'movement', 'control', 'command', 'stamina']


/** 이 행동으로 얻는 경험치와 피로 변화. */
function effect(isPitcher: boolean, a: MyAction): { exp: Partial<Record<Rating, number>>; fatigue: number } {
  switch (a.kind) {
    case 'batting': return { exp: { contact: 4, power: 4, eye: 3 }, fatigue: 7 }
    case 'fielding': return { exp: { fielding: 4, arm: 2 }, fatigue: 6 }
    case 'conditioning': return { exp: isPitcher ? { stamina: 4 } : { speed: 4 }, fatigue: 8 }
    case 'pitching': return { exp: { velocity: 3, stuff: 3, movement: 3, control: 3, command: 3 }, fatigue: 7 }
    case 'rest': return { exp: {}, fatigue: -30 }
    case 'allround': return { exp: Object.fromEntries((isPitcher ? PITCH_KEYS : BAT_KEYS).map(k => [k, isPitcher ? 2 : 1.5])), fatigue: 7 }
  }
}

/** 빠르게 넘길 때 이 훈련 대신 쉬어야 하나: 지금 피로 + 훈련 피로 + 경기 예상 피로가 기준에 닿으면 쉰다(다음 날 기준을 넘지 않게 미리) */
export function autoRest(world: World, a: MyAction, hasGame: boolean): boolean {
  if (a.kind === 'rest') return false
  const p = world.players[world.me.playerId], st = world.status[p.id]
  return st.fatigue + effect(p.position === 'P', a).fatigue + (hasGame ? AUTO_GAME_FATIGUE : 0) >= AUTO_REST_FATIGUE - wearOf(st) / WEAR.autoRest   // 누적 피로가 높으면 일찍 쉰다
}

/** 이 훈련이 경험치를 주는 능력치들(휴식은 없다) */
export const trainedRatings = (isPitcher: boolean, kind: MyAction['kind']): Rating[] => Object.keys(effect(isPitcher, { kind }).exp) as Rating[]

/** 지금 훈련 배율이 붙어 있는 훈련 종류 */
export function boostedKinds(world: World): MyAction['kind'][] {
  const today = absDay(world), isP = myPlayer(world).position === 'P'
  const on = (world.me.boosts ?? []).filter(b => b.until >= today && b.uses !== 0 && b.mult > 1)
  return (['batting', 'fielding', 'conditioning', 'pitching', 'allround'] as const).filter(k => trainedRatings(isP, k).some(r => on.some(b => b.rating === r || b.rating === 'all')))
}

export function addBoost(world: World, b: Boost): void {
  world.me.boosts = [...(world.me.boosts ?? []), b]
}

/** 지난 usage·boost 정리. 팀이나 레벨이 바뀌어 있으면 usage를 지운다 */
export function pruneEffects(world: World): void {
  const { me } = world, today = absDay(world)
  if (me.boosts) me.boosts = me.boosts.filter(b => b.until >= today)
  if (me.health?.risk) {
    me.health.risk = me.health.risk.filter(r => r.until >= today)
    if (!me.health.risk.length) delete me.health.risk
  }
  const u = me.usage
  if (!u) return
  u.sit = u.sit?.filter(d => d >= today)
  if (!u.sit?.length) delete u.sit
  u.benched = u.benched?.filter(d => d >= today)
  if (!u.benched?.length) delete u.benched
  if (u.start !== undefined && u.start < today) delete u.start
  if (u.pen !== undefined && u.pen < today) delete u.pen
  if (u.order && u.order.until < today) delete u.order
  if (u.bullpen && u.bullpen.until < today) delete u.bullpen
  if (u.club !== clubKey(me.teamId, me.level) || Object.keys(u).length === 1) delete me.usage // 1 = club만 남음
}

/** 할 수 없는 이유(한국어) 또는 null. */
export function validateAction(world: World, a: MyAction): string | null {
  const p = myPlayer(world)
  const isP = p.position === 'P'
  if (isP && (a.kind === 'batting' || a.kind === 'fielding')) return `투수는 ${a.kind === 'batting' ? '타격' : '수비'} 훈련을 할 수 없습니다`
  if (!isP && a.kind === 'pitching') return '야수는 투구 훈련을 할 수 없습니다'
  if (a.kind === 'fielding' && a.position !== undefined && !(FIELD_POSITIONS as readonly string[]).includes(a.position)) return '수비 훈련 포지션이 올바르지 않습니다'
  if (a.kind === 'pitching' && a.family !== undefined && !trainableFamilies(p).includes(a.family)) return '던지지 않는 구종 계열은 훈련할 수 없습니다'
  if (a.kind === 'fielding' && a.position && !trainablePositions(p, world.status[p.id].practice).includes(a.position)) return '포지션 변경이나 확대가 확정돼야 그 포지션을 훈련할 수 있습니다'
  if (world.status[p.id].injury && a.kind !== 'rest') return '부상 중에는 휴식만 할 수 있습니다'
  return null
}

/** 수비 훈련을 고를 수 있는 포지션: 주 포지션, 연습 중(변경·확대 확정), 이미 소화할 수 있는 곳 */
export const trainablePositions = (p: Player, practice: FieldPosition[]): FieldPosition[] =>
  p.posSkill ? FIELD_POSITIONS.filter(x => x === p.position || practice.includes(x) || p.posSkill![x] >= ELIGIBLE_SKILL) : []

/** 투구 훈련을 고를 수 있는 구종 계열: 지금 던지는 구종이 있는 계열 */
export const trainableFamilies = (p: Player): PitchFamily[] => {
  const have = new Set(Object.keys(repertoireOf(p)).map(t => PITCH_INFO[t as PitchType].family))
  return (['fastball', 'breaking', 'offspeed'] as const).filter(f => have.has(f))
}
/** 고르지 않으면 주무기(숙련도가 가장 높은 구종)의 계열 */
export function mainFamily(p: Player): PitchFamily {
  const r = repertoireOf(p), top = (Object.keys(r) as PitchType[]).sort((a, b) => r[b]! - r[a]!)[0]
  return PITCH_INFO[top].family
}

/** 내 선수의 포지션 숙련도를 올린다. 연습하던 포지션이 뛸 수 있는 수준이 되면 알린다. */
export function gainPosSkill(world: World, pos: FieldPosition, amount: number): void {
  const p = myPlayer(world), st = world.status[p.id]
  if (!p.posSkill) return
  p.posSkill[pos] = Math.min(100, p.posSkill[pos] + amount)
  if (st.practice.includes(pos) && p.posSkill[pos] >= ELIGIBLE_SKILL) {
    if (world.me.posSwitch === pos) { switchPosition(world); fillPractice(world); return } // 준비하던 전환: 이제 옮긴다
    st.practice = st.practice.filter(x => x !== pos)
    addNews(world, `${POSITION_KO[pos]} 포지션 가능`, 'mine', false, { ...fromRole(world, 'coach'), bio: '' })
    fillPractice(world)
  }
}

export function applyAction(world: World, a: MyAction): void {
  const why = validateAction(world, a)
  if (why) throw new Error(why)
  const p = myPlayer(world), st = world.status[p.id]
  const { exp, fatigue } = effect(p.position === 'P', a)
  const today = absDay(world), used = new Set<Boost>()
  for (const [k, v] of Object.entries(exp) as [Rating, number][]) {
    const hits = (world.me.boosts ?? []).filter(b => b.until >= today && b.uses !== 0 && (b.rating === k || b.rating === 'all'))
    for (const b of hits) used.add(b)
    const mults = hits.map(b => b.mult) // 늘리는 효과는 가장 큰 것 하나, 줄이는 효과는 가장 작은 것을 곱한다
    st.exp[k] = (st.exp[k] ?? 0) + v * Math.max(1, ...mults.filter(m => m >= 1)) * Math.min(1, ...mults) * trainMult(world, k)   // 코치 성향 보너스
  }
  for (const b of used) if (b.uses !== undefined) b.uses--
  const focus = world.me.focus
  if (focus && world.phase === 'offseason' && focus.year === world.year && a.kind !== 'rest') st.exp[focus.rating] = (st.exp[focus.rating] ?? 0) + FOCUS_EXP
  if (a.kind === 'rest') st.restDay = world.dayIndex // 부진 중의 휴식은 그날 경기에 빠졌을 때만 감을 돌려놓는다(하루를 마칠 때 본다)
  // 다쳐 있으면 쉬는 날이 재활 훈련 날이다: 부위·단계별 프로그램의 경험치가 쌓인다
  if (a.kind === 'rest' && st.injury) for (const [k, v] of Object.entries(rehabPlan(world)?.exp ?? {}) as [Rating, number][]) st.exp[k] = (st.exp[k] ?? 0) + v
  if (world.me.boosts) world.me.boosts = world.me.boosts.filter(b => b.uses !== 0)
  st.fatigue = clamp(st.fatigue + (fatigue < 0 ? fatigue * recoveryMult(st) : fatigue), 0, 100)   // 휴식도 누적 피로가 높으면 덜 풀린다

  if (a.kind === 'pitching' && p.pitch) {
    const fam = a.family ?? mainFamily(p), rep = (p.repertoire ??= { ...repertoireOf(p) })
    for (const t of Object.keys(rep) as PitchType[]) if (PITCH_INFO[t].family === fam) rep[t] = Math.min(100, rep[t]! + TRAIN_PITCH_GAIN * trainTaper(rep[t]!))
    pruneLearning(world)
  }
  if (a.kind === 'fielding' && p.posSkill) {
    const targets = new Set<FieldPosition>(st.practice)
    const chosen = a.position ?? FIELD_POSITIONS.find(x => x === p.position) // 고르지 않으면 주 포지션
    if (chosen) targets.add(chosen)
    for (const pos of targets) gainPosSkill(world, pos, TRAIN_SKILL_GAIN * trainTaper(p.posSkill[pos]))
  }
}

export const ratingOf = (p: Player, k: Rating): number => (p.pitch && PITCH_KEYS.includes(k) ? p.pitch[k as keyof typeof p.pitch] : p.bat[k as keyof typeof p.bat]) as number

/** 능력치를 낮은 순으로(같으면 선언 순서). */
export function weakestRatings(p: Player): Rating[] {
  const keys = p.position === 'P' ? PITCH_KEYS : BAT_KEYS
  return [...keys].sort((a, b) => ratingOf(p, a) - ratingOf(p, b))
}

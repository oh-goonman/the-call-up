import { TEAMS } from '../data/teams'
import { createRng, hashSeed, type Rng } from '../sim/rng'
import { levelAt, npcOf } from '../npc/state'
import type { Level } from '../data/teams'
import { TEAM_BUDGET_K } from './rules'
import type { World } from './world'

/**
 * 구단 프런트와 감독의 성향. 둘 다 사용자에게 이름이 보이지 않는 내부 값이고, 규칙이 아니라 지향점이다.
 * 구단 시드로 정해져서 같은 시드면 항상 같다. 월드 난수는 쓰지 않는다.
 * 새로 만든 항목이라 이 값을 쓰는 곳이 늘면 월드를 만들 때 fronts·managers를 미리 두어 저장 순서를 같게 한다.
 */

/** 윈나우, 리빌딩, 육성중심, 데이터, 전통, 빅마켓, 스몰마켓 */
export type FrontStyle = 'winNow' | 'rebuild' | 'develop' | 'data' | 'traditional' | 'bigMarket' | 'smallMarket'
/** 전통형 / 분업형(보직 분업) / 분석형 */
export type Era = 'classic' | 'specialist' | 'analytic'
/** 타순 결정 / 투수 기용 / 선발 외 선수 활용 */
export type ManagerStyle = { order: Era; pitching: Era; bench: Era }
export type Front = { style: FrontStyle; since: number; lows?: number; misses?: number; pay?: number }   // lows: 연속으로 승률 0.45를 못 넘긴 시즌 수, misses: 기대했는데 포스트시즌에 못 오른 시즌 수(연속), pay: 지난 시즌 말 연봉 총액
export type Manager = { style: ManagerStyle; since: number; n: number; from?: number }   // n은 그 구단의 몇 번째 감독인지(1부터). from은 선임 때까지 치른 경기 수(그 뒤 일정 경기 동안은 평가하지 않는다)

export const ERAS: Era[] = ['classic', 'specialist', 'analytic']
export const DOMAINS = ['order', 'pitching', 'bench'] as const
const PLAIN_FRONTS: FrontStyle[] = ['winNow', 'rebuild', 'develop', 'data', 'traditional']

/** 시장 규모 등급: 예산 상위 두 등급은 big, 하위 두 등급은 small */
export const marketOf = (teamId: string): 'big' | 'mid' | 'small' => {
  const k = TEAM_BUDGET_K[teamId] ?? 210_000
  return k >= 270_000 ? 'big' : k <= 160_000 ? 'small' : 'mid'
}

export const pickWeighted = <T>(rng: Rng, items: readonly T[], weights: readonly number[]): T => {
  const total = weights.reduce((a, b) => a + b, 0)
  let x = rng.next() * total
  for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i] }
  return items[items.length - 1]
}

/** 그 구단의 프런트가 각 성향일 확률(generateFrontStyle과 같다). 성향별 수치의 리그 평균을 맞출 때 쓴다 */
export function frontProbs(teamId: string): Record<FrontStyle, number> {
  const m = marketOf(teamId), plain = m === 'mid' ? 0.2 : 0.1
  return { winNow: plain, rebuild: plain, develop: plain, data: plain, traditional: plain, bigMarket: m === 'big' ? 0.5 : 0, smallMarket: m === 'small' ? 0.5 : 0 }
}

/** 프런트 성향. 큰 시장은 빅마켓형이, 작은 시장은 스몰마켓형이 절반이고 나머지 다섯 유형은 고르게 나눈다(중간 시장은 다섯 유형만) */
export function generateFrontStyle(seed: number, teamId: string): FrontStyle {
  const rng = createRng(hashSeed(seed, 'front', teamId))
  const market = marketOf(teamId)
  if (market === 'mid') return pickWeighted(rng, PLAIN_FRONTS, PLAIN_FRONTS.map(() => 1))
  const special: FrontStyle = market === 'big' ? 'bigMarket' : 'smallMarket'
  return pickWeighted(rng, [special, ...PLAIN_FRONTS], [5, 1, 1, 1, 1, 1])
}

/**
 * 감독 성향(n번째 감독). 기준 성향 하나를 고르고 분야마다 절반은 기준을, 나머지는 다른 두 성향을 4분의 1씩 따른다
 * (분야 하나는 각 성향이 정확히 3분의 1이고, 두 분야가 같은 성향일 확률은 37.5%).
 * prev(해임된 감독)가 있으면 그 감독의 성향이었던 분야는 같은 성향이 나올 확률을 낮춘다.
 */
export function generateManagerStyle(seed: number, teamId: string, n: number, prev?: ManagerStyle): ManagerStyle {
  const rng = createRng(hashSeed(seed, 'manager', teamId, n))
  const base = pickWeighted(rng, ERAS, [1, 1, 1])
  const style = {} as ManagerStyle
  for (const d of DOMAINS) {
    const w = ERAS.map(e => (e === base ? 0.5 : 0.25) * (prev && prev[d] === e ? 0.4 : 1))
    style[d] = pickWeighted(rng, ERAS, w)
  }
  return style
}

/** 그 구단의 프런트. 처음 부르면 만들어 world.fronts에 넣는다(옛 저장은 여기서 채운다) */
export function frontOf(world: World, teamId: string): Front {
  const fronts = (world.fronts ??= {})
  return (fronts[teamId] ??= { style: generateFrontStyle(world.seed, teamId), since: world.year })
}

/** 마이너 감독의 성향: 분야마다 절반은 구단 메이저 감독을 따르고 나머지는 레벨마다 시드로 정한다 */
function farmStyle(seed: number, teamId: string, level: Level, major: ManagerStyle): ManagerStyle {
  const rng = createRng(hashSeed(seed, 'farm', teamId, level)), style = {} as ManagerStyle
  for (const d of DOMAINS) style[d] = rng.next() < 0.5 ? major[d] : pickWeighted(rng, ERAS, [1, 1, 1])
  return style
}

/** 그 구단의 그 레벨 감독(기본: 내 구단이면 내 레벨, 아니면 메이저). 메이저 감독은 처음 부르면 만들어 저장하고, 마이너 감독의 성향은 저장하지 않는다 */
export function managerOf(world: World, teamId: string, level: Level = levelAt(world, teamId)): Manager {
  const managers = (world.managers ??= {})
  const major = (managers[teamId] ??= { style: generateManagerStyle(world.seed, teamId, 1), since: world.year, n: 1 })
  return level === 'MLB' ? major : { ...major, style: farmStyle(world.seed, teamId, level, major.style) }
}

/** 감독 이름은 그 구단의 감독 NPC 이름을 그대로 쓴다 */
export const managerName = (world: World, teamId: string, level?: Level): string => npcOf(world, 'manager', teamId, level).name

/**
 * 성향별 값 표를 구단 수로 가중한 리그 평균에 맞춘다(리그 전체 합계가 성향 때문에 달라지지 않게).
 * mult에 든 키는 평균으로 나눠 평균을 1로, add에 든 키는 평균을 빼 평균을 0으로 만든다. 나머지 키는 그대로 둔다.
 * weights를 주지 않으면 성향별 구단 수의 기대값(styleWeights)을 쓴다.
 */
export function normalizeStyles<P extends Record<string, number>>(raw: Record<FrontStyle, P>, o: { mult?: readonly (keyof P)[]; add?: readonly (keyof P)[]; weights?: Record<FrontStyle, number> }): Record<FrontStyle, P> {
  const w = o.weights ?? styleWeights(), total = Object.values(w).reduce((a, b) => a + b, 0), styles = Object.keys(raw) as FrontStyle[]
  const mean = (k: keyof P) => styles.reduce((s, st) => s + raw[st][k] * w[st], 0) / total
  const out = {} as Record<FrontStyle, P>
  for (const st of styles) {
    const p = { ...raw[st] }
    for (const k of o.mult ?? []) p[k] = (raw[st][k] / mean(k)) as P[keyof P]
    for (const k of o.add ?? []) p[k] = (raw[st][k] - mean(k)) as P[keyof P]
    out[st] = p
  }
  return out
}

/** 성향별 구단 수 기대값(구단 분포의 합). 성향 값을 리그 평균에 맞출 때 가중치로 쓴다 */
export function styleWeights(): Record<FrontStyle, number> {
  const w: Record<FrontStyle, number> = { winNow: 0, rebuild: 0, develop: 0, data: 0, traditional: 0, bigMarket: 0, smallMarket: 0 }
  for (const t of TEAMS) { const p = frontProbs(t.id); for (const s of Object.keys(w) as FrontStyle[]) w[s] += p[s] }
  return w
}

/**
 * 코치 성향(레벨마다 한 명). 사용자에게 직접 보이지 않는 내부 값이고, 한마디와 요청 의견 문구에서 드러난다.
 * 지도 방식은 감독의 Era를 그대로 쓴다(타격·투구 따로). 훈련 강도는 훈련 경험치와 훈련 중 부상을, 육성 철학은 어느 연령대의 훈련 경험치에 보너스를 줄지를 정한다.
 * 효과는 모두 보너스뿐이고 다른 쪽을 깎지 않는다(C-2에서 적용). 구단 시드로 정해져서 같은 시드면 항상 같다.
 */
export type Intensity = 'hard' | 'normal' | 'soft'
type Focus = 'youth' | 'balanced' | 'veteran'
export type CoachStyle = { hitting: Era; pitching: Era; intensity: Intensity; focus: Focus }
export type Coach = { style: CoachStyle; since: number; n: number }
const INTENSITIES: Intensity[] = ['hard', 'normal', 'soft']
const FOCUSES: Focus[] = ['youth', 'balanced', 'veteran']

/**
 * n번째 코치의 성향. 지도 방식은 데이터형 프런트면 분석형이, 전통형 프런트면 고전형이 1.5배 나오고, 육성 철학은 리빌딩형 프런트면 유망주형이,
 * 윈나우형 프런트면 베테랑형이 2배 나온다. 두 쌍의 프런트 성향은 구단 수가 같아서 리그 전체 분포는 고르다. 훈련 강도는 고르게 나온다.
 */
export function generateCoachStyle(seed: number, teamId: string, n: number, front: FrontStyle, prev?: CoachStyle): CoachStyle {
  const rng = createRng(hashSeed(seed, 'coach', teamId, n))
  const away = <T>(w: number, value: T, was?: T) => (was !== undefined && value === was ? w * 0.4 : w)   // 해임된 코치와 같은 값은 덜 나온다
  const era = (was?: Era): Era => pickWeighted(rng, ERAS, [away(front === 'traditional' ? 1.5 : 1, 'classic', was), away(1, 'specialist', was), away(front === 'data' ? 1.5 : 1, 'analytic', was)])
  const hitting = era(prev?.hitting), pitching = era(prev?.pitching)
  const intensity = pickWeighted(rng, INTENSITIES, INTENSITIES.map(i => away(1, i, prev?.intensity)))
  const focus = pickWeighted(rng, FOCUSES, [away(front === 'rebuild' ? 2 : 1, 'youth', prev?.focus), away(1, 'balanced', prev?.focus), away(front === 'winNow' ? 2 : 1, 'veteran', prev?.focus)])
  return { hitting, pitching, intensity, focus }
}

/** 마이너 코치의 성향: 항목마다 절반은 구단 메이저 코치를 따르고 나머지는 레벨마다 시드로 정한다 */
function farmCoachStyle(seed: number, teamId: string, level: Level, major: CoachStyle): CoachStyle {
  const rng = createRng(hashSeed(seed, 'farmcoach', teamId, level))
  const own = <T>(items: readonly T[], followed: T): T => (rng.next() < 0.5 ? followed : pickWeighted(rng, items, items.map(() => 1)))
  return { hitting: own(ERAS, major.hitting), pitching: own(ERAS, major.pitching), intensity: own(INTENSITIES, major.intensity), focus: own(FOCUSES, major.focus) }
}

/** 그 구단의 그 레벨 코치(기본: 내 구단이면 내 레벨, 아니면 메이저). 메이저 코치는 처음 부르면 만들어 world.coaches에 넣고, 마이너 코치의 성향은 저장하지 않는다 */
export function coachOf(world: World, teamId: string, level: Level = levelAt(world, teamId)): Coach {
  const coaches = (world.coaches ??= {})
  const major = (coaches[teamId] ??= { style: generateCoachStyle(world.seed, teamId, 1, frontOf(world, teamId).style), since: world.year, n: 1 })
  return level === 'MLB' ? major : { ...major, style: farmCoachStyle(world.seed, teamId, level, major.style) }
}

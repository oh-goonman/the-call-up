/* 관리자 모드의 시험 선수: 미리 정해 둔 선수와, 값 읽기·바꾸기 */
import { BASE_DIST, BATTER_STYLES, PITCHER_STYLES } from '../sim/styles'
import { PITCH_TYPES, repertoireOf, type PitchType } from '../sim/repertoire'
import { ELIGIBLE_SKILL, type BatterStyles, type FieldPosition, type PitcherStyles } from '../sim/types'
import { npcOf } from '../npc/state'
import { clampRating, FIELD_POSITIONS, jitterDist, type MyPlayerInput } from './generate'
import { salaryOf } from './market'
import { SERVICE_DAYS_PER_YEAR } from './rules'
import { createWorld, worldRng, type CareerStyle, type World } from './world'

export type PresetKind = 'hitter' | 'pitcher'
const BASE = { nationality: 'KOR', age: 19, heightCm: 183, weightKg: 85, bats: 'R', throws: 'R', careerStyle: 'steady' } as const
const PRESETS: Record<PresetKind, MyPlayerInput> = {
  hitter: { ...BASE, name: '시험타자', position: 'SS', batStyles: { s1: 'contact', s2: 'speed', s3: 'calm', s5: 'balanced' }, pitchStyles: null },
  pitcher: { ...BASE, name: '시험투수', position: 'P', batStyles: { s1: 'contact', s2: 'speed', s3: 'calm', s5: 'balanced' }, pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout', s5: 'fastball' } },
}
/** 언제 만들어도 같은 월드. 리그를 미리 돌리지 않고 개막일에 시작해 감독 면담부터 한다 */
export function createPreset(kind: PresetKind): World {
  const world = createWorld({ seed: 1, me: PRESETS[kind] })
  world.me.review = true
  return world
}

export type Edit = {
  ratings: Record<string, number>
  styles: { s1: string; s2: string; s3: string; s4: string; s5: string }
  pitches: Partial<Record<PitchType, number>> | null      // 투수. 0은 던지지 않음
  positions: Record<FieldPosition, number> | null         // 야수
  age: number; service: number; salaryK: number; years: number
  trust: { manager: number; coach: number; front: number }
  popularity: number
}
const ROLES = ['manager', 'coach', 'front'] as const

export function readEdit(world: World): Edit {
  const id = world.me.playerId, p = world.players[id], st = world.status[id], isP = p.position === 'P'
  const styles = isP ? p.pitchStyles! : p.batStyles
  return {
    ratings: { ...(isP ? p.pitch! : p.bat) },
    styles: { s1: styles.s1, s2: styles.s2, s3: styles.s3, s4: world.me.careerStyle ?? 'steady', s5: styles.s5 ?? (isP ? 'fastball' : 'balanced') },
    pitches: isP ? Object.fromEntries(PITCH_TYPES.map(t => [t, repertoireOf(p)[t] ?? 0])) : null,
    positions: isP ? null : { ...p.posSkill! },
    age: p.age, service: Math.floor(st.mlbDays / SERVICE_DAYS_PER_YEAR),
    salaryK: salaryOf(world, id), years: st.contract?.yearsLeft ?? 1,
    trust: Object.fromEntries(ROLES.map(r => [r, npcOf(world, r).trust])) as Edit['trust'],
    popularity: world.me.popularity,
  }
}

const within = (label: string, x: number, lo: number, hi: number): number => {
  if (!Number.isFinite(x) || x < lo || x > hi) throw new Error(`${label}: ${lo}~${hi} 사이의 값이어야 합니다`)
  return Math.round(x)
}

/** 바꾼 값만 넣는다. 스타일 시기 제한과 적응 기간은 없다 */
export function applyEdit(world: World, e: Edit): void {
  const id = world.me.playerId, p = world.players[id], st = world.status[id], isP = p.position === 'P', was = readEdit(world)
  const ratings = (isP ? p.pitch! : p.bat) as unknown as Record<string, number>
  for (const [k, v] of Object.entries(e.ratings)) ratings[k] = clampRating(within('능력치', v, 20, 80))
  if (isP) {
    const rep = Object.fromEntries(Object.entries(e.pitches!).filter(([, v]) => v! > 0).map(([t, v]) => [t, within('구종 숙련도', v!, 1, 100)]))
    if (!rep.four) throw new Error('포심 패스트볼은 빼지 못합니다')
    if (JSON.stringify(e.pitches) !== JSON.stringify(was.pitches)) p.repertoire = rep
  } else {
    for (const pos of FIELD_POSITIONS) within('포지션 숙련도', e.positions![pos], 0, 100)
    if (p.position !== 'DH' && e.positions![p.position as FieldPosition] < ELIGIBLE_SKILL) throw new Error(`주 포지션의 숙련도는 ${ELIGIBLE_SKILL} 이상이어야 합니다`)
    p.posSkill = { ...e.positions! }
  }
  const { s4, ...axes } = e.styles
  world.me.careerStyle = s4 as CareerStyle
  if ((Object.keys(axes) as (keyof typeof axes)[]).some(k => axes[k] !== was.styles[k])) {
    if (isP) p.pitchStyles = { ...p.pitchStyles!, ...axes } as PitcherStyles
    else p.batStyles = { ...p.batStyles, ...axes } as BatterStyles
    const s1 = isP ? PITCHER_STYLES.s1[p.pitchStyles!.s1].dist : BATTER_STYLES.s1[p.batStyles.s1].dist
    if (e.styles.s1 !== was.styles.s1) p.dist = jitterDist(worldRng(world), { ...BASE_DIST, ...s1 })
  }
  p.age = within('나이', e.age, 16, 50)
  const service = within('서비스 연차', e.service, 0, 20)
  if (service !== was.service) st.mlbDays = service * SERVICE_DAYS_PER_YEAR
  within('연봉', e.salaryK, 1, 1_000_000)
  const salaryK = e.salaryK, years = within('남은 계약', e.years, 1, 15)
  if (salaryK !== was.salaryK || years !== was.years) st.contract = { ...st.contract, salaryK, yearsLeft: years }
  for (const r of ROLES) npcOf(world, r).trust = within('신뢰', e.trust[r], 0, 100)
  world.me.popularity = within('인기', e.popularity, 0, 100)
}

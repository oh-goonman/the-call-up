import type { BattingLine, PitchingLine } from '../sim/game'
import type { Rng } from '../sim/rng'
import type { InjuryPart, InjurySpec, PlayerStatus } from './world'


/** 그날 능력치 가감: 피로 감점(피로 60 초과분 ÷ 12)과 적응 기간(스타일 변경·긴 부상 복귀 뒤 −2). 무작위 흔들림은 없다 */
export function conditionDelta(fatigue: number, adaptDays: number): number {
  return Math.max(-6, (Math.round(-Math.max(0, fatigue - 60) / 12) - (adaptDays > 0 ? 2 : 0)) || 0)   // −0을 0으로
}

/** 한 경기에 나온 피로. 많이 던지고 많이 들어설수록, 고생한 경기(주자·실점·범타)일수록 크다. 투수는 투구 기록만 본다 */
export function gameFatigue(bat: BattingLine | undefined, pitch: PitchingLine | undefined): number {
  if (pitch) return Math.round(1 + pitch.pitches / 9 + (pitch.h + pitch.bb + pitch.hbp) * 0.3 + pitch.r * 0.5)
  if (!bat) return 1
  return Math.round(1 + bat.pa * 0.2 + (bat.ab - bat.h) * 0.6 + (bat.h + bat.bb + bat.hbp) * 0.2 + bat.sb + bat.cs)
}

/** 언제 생길 수 있나: T 훈련 중, G 경기 중, A 경기 후. who가 없으면 투수·타자 공통 */
export type InjuryMoment = 'training' | 'game' | 'after'
const MOMENT: Record<InjuryMoment, string> = { training: 'T', game: 'G', after: 'A' }
/** 부상 목록의 한 줄: 이름, 생길 수 있는 때(TGA), 투수·타자 전용(없으면 공통), 부위, 원인 태그 */
type Entry = [name: string, moments: string, who: 'P' | 'B' | undefined, part: InjuryPart, tags: string]
/** 원인 태그: a 던지는 팔(구종) l 피로·누적 w 스윙 h 사구 f 파울 타구 g 타구 처리 d 다이빙·펜스 t 송구 s 슬라이딩 r 전력 질주 c 충돌 */
const INJURIES: Record<InjurySpec['severity'], { list: Entry[]; min: number; max: number }> = {
  minor: { min: 2, max: 10, list: [
    ['근육 뭉침', 'TA', undefined, 'leg', 'lr'], ['경미한 허리 통증', 'TGA', undefined, 'trunk', 'lw'], ['발목 염좌', 'TG', undefined, 'ankle', 'rsf'],
    ['손가락 물집', 'TGA', 'P', 'hand', 'a'], ['손톱 깨짐', 'TG', 'P', 'hand', 'a'], ['전완근 뭉침', 'TA', 'P', 'forearm', 'a'], ['어깨 뻐근함', 'TA', 'P', 'shoulder', 'al'],
    ['손가락 타박상', 'TG', 'B', 'hand', 'gfs'], ['사구 타박상', 'G', 'B', 'trunk', 'h'], ['파울 타구 타박상', 'TG', 'B', 'ankle', 'f'], ['손목 통증', 'TGA', 'B', 'forearm', 'ws'],
    ['송구 어깨 통증', 'GA', 'B', 'shoulder', 'tl'],
  ] },
  moderate: { min: 11, max: 40, list: [
    ['햄스트링 부분 손상', 'TG', undefined, 'leg', 'rs'], ['옆구리 근육 파열', 'TGA', undefined, 'trunk', 'wtl'], ['사타구니 염좌', 'TG', undefined, 'leg', 'rd'], ['뇌진탕', 'G', undefined, 'head', 'hcd'],
    ['팔꿈치 염증', 'TA', 'P', 'elbow', 'a'], ['어깨 근육 염좌', 'TGA', 'P', 'shoulder', 'al'], ['광배근 손상', 'TGA', 'P', 'trunk', 'al'],
    ['손목 염좌', 'TGA', 'B', 'forearm', 'wsd'], ['손가락 골절', 'TG', 'B', 'hand', 'ghs'], ['종아리 근육 파열', 'TG', 'B', 'leg', 'r'],
    ['어깨 근육 염좌', 'TGA', 'B', 'shoulder', 'td'],
  ] },
  major: { min: 41, max: 120, list: [
    ['십자인대 파열', 'TG', undefined, 'knee', 'scdr'], ['아킬레스건 파열', 'TG', undefined, 'leg', 'r'],
    ['팔꿈치 인대 파열', 'TGA', 'P', 'elbow', 'a'], ['어깨 관절와순 손상', 'GA', 'P', 'shoulder', 'a'], ['회전근개 파열', 'TA', 'P', 'shoulder', 'a'],
    ['손목 골절', 'TGA', 'B', 'forearm', 'hds'], ['유구골 골절', 'TGA', 'B', 'hand', 'w'], ['안와 골절', 'G', 'B', 'head', 'hc'],
    ['어깨 관절와순 손상', 'GA', 'B', 'shoulder', 'td'],
  ] },
}

/** 부상의 원인 → 태그 */
const causeTag = (cause: string): string => cause.startsWith('pitch:') ? 'a' : ({ load: 'l', swing: 'w', hbp: 'h', foul: 'f', fielding: 'g', diving: 'd', throw: 't', slide: 's', sprint: 'r', collision: 'c' } as Record<string, string>)[cause] ?? 'l'
/** 구종별로 던지는 팔의 어느 부위가 다치기 쉬운가(가중) */
const PITCH_PARTS: Record<string, Partial<Record<InjuryPart, number>>> = {
  fast: { elbow: 3, shoulder: 3, forearm: 1, hand: 0.5, trunk: 0.5 }, break: { elbow: 3, forearm: 2, shoulder: 1, hand: 0.5, trunk: 0.5 },
  off: { shoulder: 3, hand: 1.5, elbow: 1, forearm: 0.5, trunk: 0.5 }, split: { elbow: 2.5, hand: 2, forearm: 1, shoulder: 1, trunk: 0.5 },
}
const PITCH_GROUP: Record<string, string> = { four: 'fast', two: 'fast', cutter: 'fast', slider: 'break', curve: 'break', sweeper: 'break', change: 'off', splitter: 'split', fork: 'split' }

/**
 * moment를 주면 그때 생길 수 있는 부상 가운데서 고른다. 확률을 시점별로 나누는 것은 부르는 쪽이 risk로 한다.
 * causes는 그 상황에서 부상의 원인이 될 수 있는 것과 가중. 부상이 나면 그 가운데 하나를 뽑고 그 원인에 맞는 부상을 고른다(맞는 게 없으면 피로·누적으로 본다)
 */
/** 부위별 회복 일수 배수와 몇몇 큰 부상의 배수. 팔꿈치·무릎은 길고 손·머리는 짧다 */
export const PART_DAYS: Record<InjuryPart, number> = { shoulder: 1.1, elbow: 1.15, forearm: 1, hand: 0.9, trunk: 1, leg: 1, knee: 1.2, ankle: 0.9, head: 0.9 }
const NAME_DAYS: Record<string, number> = { '팔꿈치 인대 파열': 1.25, '십자인대 파열': 1.2, '아킬레스건 파열': 1.15 }
/** 개편 효과를 켜고 끄는 스위치(측정용) */
export const INJURY_FX = { recur: true, days: true, scar: true }
/** 같은 부위를 다시 다칠 위험: 1년 안에 다쳤던 부위는 3배(큰 부상이었으면 4배)로 뽑힌다 */
const RECUR = 3, RECUR_MAJOR = 4

export function rollInjury(rng: Rng, o: { pitcher: boolean; pitches: number; fatigue: number; risk?: number; moment?: InjuryMoment; causes?: [cause: string, weight: number][] | (() => [cause: string, weight: number][]); recent?: { part: InjuryPart; major: boolean }[] }): InjurySpec | null {
  const p = (o.pitcher ? 0.003 + o.pitches * 0.00005 + o.fatigue * 0.00003 : 0.002 + o.fatigue * 0.00003) * (o.risk ?? 1)
  if (rng.next() >= p) return null
  const u = rng.next()
  const severity: InjurySpec['severity'] = u < 0.6 ? 'minor' : u < 0.9 ? 'moderate' : 'major'
  const t = INJURIES[severity]
  const fits = (e: Entry) => (!e[2] || e[2] === (o.pitcher ? 'P' : 'B')) && (!o.moment || e[1].includes(MOMENT[o.moment]))
  const pool = t.list.filter(fits)
  // 원인을 고르고, 그 원인에 맞는 부상만 남긴다
  const causes = ((typeof o.causes === 'function' ? o.causes() : o.causes) ?? []).filter(([, w]) => w > 0)   // 함수면 다쳤을 때만 만든다(경기 중엔 타석마다 굴린다)
  let cause: string | undefined, entries = pool
  if (causes.length) {
    cause = 'load'; entries = pool.filter(e => e[4].includes('l'))
    let x = rng.next() * causes.reduce((a, [, w]) => a + w, 0)
    const picked = causes.find(([, w]) => (x -= w) < 0) ?? causes[causes.length - 1]
    const tag = causeTag(picked[0]), match = pool.filter(e => e[4].includes(tag))
    if (match.length) { cause = picked[0]; entries = match }
  }
  if (!entries.length) entries = pool
  const parts = cause ? PITCH_PARTS[PITCH_GROUP[cause.slice(6)]] : undefined
  const recur = (part: InjuryPart) => { const r = INJURY_FX.recur ? (o.recent ?? []).filter(x => x.part === part) : []; return r.length ? (r.some(x => x.major) ? RECUR_MAJOR : RECUR) : 1 }
  const weights = entries.map(e => (parts ? parts[e[3]] ?? 0.3 : 1) * recur(e[3]))
  let y = rng.next() * weights.reduce((a, b) => a + b, 0), k = 0
  while (k < entries.length - 1 && (y -= weights[k]) >= 0) k++
  const e = entries[k]
  const m = INJURY_FX.days ? PART_DAYS[e[3]] * (NAME_DAYS[e[0]] ?? 1) : 1
  return { name: e[0], severity, minDays: Math.round(t.min * m), maxDays: Math.round(t.max * m), part: e[3], ...(cause && { cause }) }
}

export const midpointDays = (s: InjurySpec): number => Math.round((s.minDays + s.maxDays) / 2)

/** 등판 뒤 쉬어야 하는 일수(`availableFromDay = day + 이 값`). */
export const pitcherRest = (pitches: number, starter: boolean): number =>
  starter ? 5 : pitches >= 35 ? 3 : pitches >= 20 ? 2 : 1

/** day 전날까지 이어 던진 일수. 더블헤더 2차전이면 오늘 던진 몫은 뺀다 */
export const penStreak = (st: PlayerStatus, day: number): number =>
  st.lastPitchDay === day - 1 ? st.streak ?? 0 : st.lastPitchDay === day ? (st.streak ?? 1) - 1 : 0

import { createRng, hashSeed } from '../sim/rng'
import { INJURY, PITCH_TYPES, repertoireOf, type PitchType } from '../sim/repertoire'
import type { PitchLogEntry } from '../sim/game'
import type { World } from './world'

/** 구종별 내 투구 성적: 던진 수, 타자가 휘두른 수, 헛스윙, 인플레이 타수·피안타·피홈런 */
export type PitchStat = { n: number; sw: number; wh: number; ab: number; h: number; hr: number }
export const emptyPitchStat = (): PitchStat => ({ n: 0, sw: 0, wh: 0, ab: 0, h: 0, hr: 0 })

/** 내가 던진 투구 기록을 구종별로 쌓는다 */
export function recordPitches(world: World, log: PitchLogEntry[] | undefined): void {
  if (!log?.length) return
  const st = (world.me.pitchStat ??= {})
  for (const e of log) {
    if (e.pitcherId !== world.me.playerId) continue
    const s = (st[e.type] ??= emptyPitchStat())
    s.n++
    if (e.kind === 'S') { s.sw++; s.wh++ }
    else if (e.kind === 'F') s.sw++
    else if (e.kind === 'X') {
      s.sw++
      if (e.res && e.res !== 'BB' && e.res !== 'HBP' && e.res !== 'K') { s.ab++; if (e.res === 'HR') { s.hr++; s.h++ } else if (e.res !== 'OUT') s.h++ }
    }
  }
}

/** 해가 바뀌면 지난 성적은 절반만 남긴다(표본은 이어 가되 최근이 더 무겁게). 오래된 부상 기록은 지운다 */
export function rollPitchStat(world: World): void {
  const st = world.me.pitchStat
  if (st) for (const t of Object.keys(st) as PitchType[]) { const s = st[t]!; for (const k of Object.keys(s) as (keyof PitchStat)[]) s[k] = Math.round(s[k] * 0.5) }
  if (world.me.pitchHurt) world.me.pitchHurt = world.me.pitchHurt.filter(h => h.year >= world.year - 1)
}

/** 구종별 요약: 던진 수, 피안타율(타수 대비), 헛스윙률(휘두른 공 대비) */
export const pitchLine = (s: PitchStat) => ({ n: s.n, ab: s.ab, avg: s.ab ? s.h / s.ab : null, whiff: s.sw ? s.wh / s.sw : null })

/** 전체 합산(구종별 비교의 기준) */
export function pitchTotal(world: World): PitchStat {
  const t = emptyPitchStat()
  for (const s of Object.values(world.me.pitchStat ?? {})) for (const k of Object.keys(t) as (keyof PitchStat)[]) t[k] += s![k]
  return t
}

/** 구종에 돌릴 수 있는 팔·손 부상(임시 규칙: 부상 개편 때 원인 행위로 대체한다) */
const ARM_INJURIES = new Set(['손가락 물집', '손톱 깨짐', '전완근 뭉침', '어깨 뻐근함', '팔꿈치 염증', '어깨 근육 염좌', '광배근 손상', '팔꿈치 인대 파열', '어깨 관절와순 손상', '회전근개 파열'])
export const isArmInjury = (name: string): boolean => ARM_INJURIES.has(name)

/** 던지는 중 다친 부상을 구종에 돌린다: 많이 던지고 몸에 무리가 가는 구종일수록 원인일 가능성이 크다 */
export function blamePitch(world: World): void {
  const p = world.players[world.me.playerId]
  if (p.position !== 'P') return
  const rep = repertoireOf(p), stat = world.me.pitchStat ?? {}
  const types = PITCH_TYPES.filter(t => rep[t] !== undefined)
  const w = types.map(t => ((stat[t]?.n ?? 0) + 20 * (rep[t]! / 70)) * (INJURY[t] ?? 1))
  const rng = createRng(hashSeed(world.seed, 'hurtpitch', world.year, world.dayIndex, (world.me.pitchHurt ?? []).length))
  let u = rng.next() * w.reduce((a, b) => a + b, 0), i = 0
  while (i < types.length - 1 && u >= w[i]) { u -= w[i]; i++ }
  ;(world.me.pitchHurt ??= []).push({ year: world.year, type: types[i] })
}

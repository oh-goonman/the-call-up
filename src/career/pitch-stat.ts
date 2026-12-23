import type { PitchType } from '../sim/repertoire'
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

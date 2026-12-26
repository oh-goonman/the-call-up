import type { PitchType } from '../sim/repertoire'
import type { PitchLogEntry } from '../sim/game'
import type { World } from './world'

/** 구종별 내 투구 성적: 던진 수, 타자가 휘두른 수, 헛스윙, 인플레이 타수·피안타·피홈런, 구종가치(rv, 막아 낸 점수. 예전 저장에는 없다) */
export type PitchStat = { n: number; sw: number; wh: number; ab: number; h: number; hr: number; rv?: number }

/**
 * 구종가치: 공 하나가 바꾼 타석의 득점 기대값(볼카운트 → 다음 볼카운트, 끝나면 그 결과)의 합을 투수 쪽(+가 좋다)으로 센다.
 * 볼카운트 가치는 0-0을 0으로 둔 메이저 평균, 결과는 평균 타석 대비 득점 가치(linear weights)다. 레벨·구장 보정은 하지 않는다.
 */
const COUNT_RV: number[][] = [ // [볼][스트라이크], 타자 쪽 득점
  [0, -0.043, -0.103], [0.038, -0.015, -0.077], [0.105, 0.034, -0.040], [0.192, 0.137, 0.064],
]
const EVENT_RV: Record<'K' | 'BB' | 'HBP' | '1B' | '2B' | '3B' | 'HR' | 'OUT', number> = { K: -0.28, OUT: -0.27, BB: 0.31, HBP: 0.33, '1B': 0.46, '2B': 0.76, '3B': 1.04, HR: 1.38 }

/** 공 하나의 구종가치(투수 쪽). 번트처럼 결과를 모르는 인플레이는 아웃으로 본다 */
export function pitchValue(e: Pick<PitchLogEntry, 'b' | 's' | 'kind' | 'res'>): number {
  const before = COUNT_RV[e.b][e.s]
  const after = e.kind === 'H' ? EVENT_RV.HBP
    : e.kind === 'B' ? (e.b === 3 ? EVENT_RV.BB : COUNT_RV[e.b + 1][e.s])
    : e.kind === 'C' || e.kind === 'S' ? (e.s === 2 ? EVENT_RV.K : COUNT_RV[e.b][e.s + 1])
    : e.kind === 'F' ? COUNT_RV[e.b][Math.min(2, e.s + 1)]
    : EVENT_RV[e.res ?? 'OUT']
  return before - after
}
export const emptyPitchStat = (): PitchStat => ({ n: 0, sw: 0, wh: 0, ab: 0, h: 0, hr: 0 })

/** 내가 던진 투구 기록을 구종별로 쌓는다 */
export function recordPitches(world: World, log: PitchLogEntry[] | undefined): void {
  if (!log?.length) return
  const st = (world.me.pitchStat ??= {})
  for (const e of log) {
    if (e.pitcherId !== world.me.playerId) continue
    const s = (st[e.type] ??= emptyPitchStat())
    s.n++
    s.rv = (s.rv ?? 0) + pitchValue(e)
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
  if (st) for (const t of Object.keys(st) as PitchType[]) { const s = st[t]!; for (const k of Object.keys(s) as (keyof PitchStat)[]) s[k] = k === 'rv' ? s[k]! * 0.5 : Math.round(s[k]! * 0.5) }
  if (world.me.pitchHurt) world.me.pitchHurt = world.me.pitchHurt.filter(h => h.year >= world.year - 1)
}

/** 구종별 요약: 던진 수, 피안타율(타수 대비), 헛스윙률(휘두른 공 대비), 구종가치(점)와 100구당 구종가치. 구종가치를 센 적 없는 예전 기록은 null */
export const pitchLine = (s: PitchStat) => ({ n: s.n, ab: s.ab, avg: s.ab ? s.h / s.ab : null, whiff: s.sw ? s.wh / s.sw : null,
  rv: s.rv === undefined ? null : s.rv, rv100: s.rv === undefined || !s.n ? null : (s.rv / s.n) * 100 })

/** 전체 합산(구종별 비교의 기준) */
export function pitchTotal(world: World): PitchStat {
  const t = emptyPitchStat()
  for (const s of Object.values(world.me.pitchStat ?? {})) { for (const k of ['n', 'sw', 'wh', 'ab', 'h', 'hr'] as const) t[k] += s![k]; if (s!.rv !== undefined) t.rv = (t.rv ?? 0) + s!.rv }
  return t
}

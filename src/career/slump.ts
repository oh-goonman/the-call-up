import type { Level } from '../data/teams'
import { DEFAULT_BASE } from './metrics'
import { clamp01 } from '../util'
import type { PaLogEntry } from '../sim/game'
import { repertoireOf, type PitchType } from '../sim/repertoire'
import { absDay, stintLog } from './form'
import { streakOf } from './streak'
import { TALK } from './rules'
import type { Pending } from './talks'
import type { World } from './world'

/** 내 선수가 관련된 타석의 결과와 기대 결과(최근 것만 남긴다) */
export type XRec = { level?: Level; o: string; x?: [number, number, number, number]; risp: boolean; on: number; rbi: number }
const XLOG = 150
/** wOBA 가중치: 볼넷·사구·1·2·3루타·홈런. 삼진과 아웃은 0 */
const W: Record<string, number> = { BB: 0.69, HBP: 0.72, '1B': 0.88, '2B': 1.25, '3B': 1.58, HR: 2.04 }
const WX = [2.04, 0.88, 1.25, 1.58] // x의 순서: 홈런, 1루타, 2루타, 3루타

export function recordPa(world: World, log: PaLogEntry[] | undefined, level = world.me.level): void {
  if (!log?.length) return
  const me = world.me.playerId, mine = log.filter(e => e.batterId === me || e.pitcherId === me)
  if (!mine.length) return
  world.me.xlog = [...(world.me.xlog ?? []), ...mine.map(({ o, x, risp, on, rbi }) => ({ level, o, ...(x && { x }), risp, on, rbi }))].slice(-XLOG)
}

/** 해마다 새로 시작한다 */
export const resetSlump = (world: World): void => { delete world.me.xlog; delete world.me.diagAt }

const actualW = (r: XRec) => W[r.o] ?? 0
const expectedW = (r: XRec) => (r.x ? r.x.reduce((a, p, i) => a + p * WX[i], 0) : actualW(r))
const bases = (o: string) => ({ '1B': 1, '2B': 2, '3B': 3, HR: 4 } as Record<string, number>)[o] ?? 0
const isHit = (o: string) => bases(o) > 0

function recentQuality(w: World) {
  const pitcher = w.players[w.me.playerId].position === 'P', level = w.me.level
  const mean = (l: Level) => w.lg?.[l]?.woba || DEFAULT_BASE.woba
  const log = w.me.xlog ?? [], limit = pitcher ? 25 : 40
  const here = log.filter(r => !r.level || r.level === level).slice(-limit)
  const before = log.filter(r => r.level && r.level !== level)
  const recent = here.length === limit ? here : [...before.slice(here.length - limit), ...here]
  const n = recent.filter(r => r.x).length
  if (n < 8) return null
  const avg = (f: (r: XRec) => number) => recent.reduce((a, r) => a + f(r) * mean(level) / mean(r.level ?? level), 0) / recent.length
  return { actual: avg(actualW), expected: avg(expectedW), base: mean(level), sign: pitcher ? -1 : 1, rel: n / (n + 20) }
}

/** 지금 레벨의 타석이 부족할 때만 이전 타석을 두 리그 평균 비율로 환산한다. */
export function luckGap(world: World): { g: number; rel: number } | null {
  const r = recentQuality(world)
  return r && { g: r.sign * (r.expected - r.actual), rel: r.rel }
}

/** 기대 wOBA가 지금 레벨 평균보다 얼마나 좋은가. 투수는 적게 허용할수록 높다. */
export function expectedQuality(world: World): { q: number; rel: number } | null {
  const r = recentQuality(world)
  return r && { q: r.sign * (r.expected - r.base), rel: r.rel }
}
/** 기대 성적의 흐름: 최근 구간이 그 이전보다 좋아졌으면 +, 나빠졌으면 −. 이전 기록이 40타석 미만이면 null */
export function expectedTrend(world: World): number | null {
  const log = world.me.xlog ?? [], pitcher = world.players[world.me.playerId].position === 'P', k = pitcher ? 25 : 40
  const recent = log.slice(-k), before = log.slice(0, -k)
  if (before.length < 40 || recent.filter(r => r.x).length < 8) return null
  const m = (xs: XRec[]) => xs.reduce((a, r) => a + expectedW(r), 0) / xs.length
  return (pitcher ? -1 : 1) * (m(recent) - m(before))
}

type Luck = { score: number; label: string; detail: string }

/** 통계적 불운: 맞은(친) 타구의 질에 견줘 결과가 얼마나 나빴나. 안타·장타·종합(wOBA)·인플레이·홈런·득점권을 한 점수로 묶고, 가장 어긋난 것을 이름표로 쓴다 */
export function luckOf(world: World): Luck {
  const log = world.me.xlog ?? [], pitcher = world.players[world.me.playerId].position === 'P'
  const recent = log.slice(-(pitcher ? 25 : 40)), bip = recent.filter(r => r.x)
  if (bip.length < 8) return { score: 0, label: '', detail: '' }
  const n = recent.length, sum = (f: (r: XRec) => number, xs = recent) => xs.reduce((a, r) => a + f(r), 0)
  const woba = (xs: XRec[]) => [sum(actualW, xs), sum(expectedW, xs)]
  const [aw, xw] = woba(recent)
  const ab = recent.filter(r => !['BB', 'HBP'].includes(r.o)), xhit = sum(r => (r.x ? r.x[0] + r.x[1] + r.x[2] + r.x[3] : isHit(r.o) ? 1 : 0), ab)
  const hits = sum(r => (isHit(r.o) ? 1 : 0), ab), xtb = sum(r => (r.x ? 4 * r.x[0] + r.x[1] + 2 * r.x[2] + 3 * r.x[3] : bases(r.o)), ab), tb = sum(r => bases(r.o), ab)
  const bipRows = recent.filter(r => r.x), xhr = sum(r => r.x![0], bipRows), hr = sum(r => (r.o === 'HR' ? 1 : 0), bipRows)
  const bipHits = sum(r => (isHit(r.o) && r.o !== 'HR' ? 1 : 0), bipRows), xbipHits = sum(r => r.x![1] + r.x![2] + r.x![3], bipRows)
  const rispRows = recent.filter(r => r.risp), rispGap = rispRows.length >= 10 ? (sum(expectedW, rispRows) - sum(actualW, rispRows)) / rispRows.length : 0
  const rel = bip.length / (bip.length + 20) // 표본이 작으면 믿지 않는다
  const sign = pitcher ? -1 : 1 // 투수는 실제가 기대보다 나쁘면(허용이 많으면) 불운
  const g = sign * (xw - aw) / n
  let score = clamp01(Math.max(0, g) / 0.06) * rel
  // 능력 변화: 기대 성적 자체가 평소(지금 이전의 기록)보다 떨어졌다면 단순 불운이 아니다
  const before = log.slice(0, -recent.length)
  if (before.length >= 40) {
    const base = sum(expectedW, before) / before.length, now = sum(expectedW, recent) / n
    if (sign * (base - now) > 0.025) score *= 0.5
  }
  // 가장 어긋난 이름표(기대 대비 실제의 부족분을 표본 크기로 정규화한 것)
  const gaps: [string, number, string][] = [
    ['안타', xhit - hits, `기대 안타 ${xhit.toFixed(1)}개, 실제 ${hits}개`],
    ['장타', (xtb - tb) / 2, `기대 루타 ${xtb.toFixed(0)}, 실제 ${tb}`],
    ['인플레이 타구', xbipHits - bipHits, `인플레이 타구 안타 기대 ${xbipHits.toFixed(1)}개, 실제 ${bipHits}개`],
    ['홈런', (xhr - hr) * 1.5, `기대 홈런 ${xhr.toFixed(1)}개, 실제 ${hr}개`],
    ['득점권', rispGap * rispRows.length, `득점권 ${rispRows.length}타석의 결과가 타구 질보다 나쁩니다`],
  ].map(([l, v, d]) => [l as string, sign * (v as number), d as string])
  gaps.sort((a, b) => b[1] - a[1])
  const top = gaps[0]
  return { score, label: top[1] > 0 ? `${top[0]} 불운` : '불운', detail: top[1] > 0 ? top[2] : `타구 질에 비해 결과가 ${(Math.abs(xw - aw) / n).toFixed(3)} 나쁩니다` }
}

/** 투수의 팀 지원 불운(성적표): 수비 지원, 불펜 지원, 득점 지원. 점수는 절반만 부담 */
function supportLuck(world: World): Luck {
  const s = world.stats[world.me.playerId]?.pitch
  if (!s || world.players[world.me.playerId].position !== 'P') return { score: 0, label: '', detail: '' }
  const out: Luck[] = []
  if (s.bf >= 60) { const def = (s.dfs ?? 0) / s.bf; if (def <= -2) out.push({ score: clamp01(-def / 8), label: '수비 지원 불운', detail: `뒤에서 받치는 수비가 평균보다 약합니다(수비력 ${(50 + def).toFixed(0)})` }) }
  if ((s.lr ?? 0) >= 12) { const rate = (s.lrs ?? 0) / s.lr!; if (rate >= 0.45) out.push({ score: clamp01((rate - 0.33) / 0.3), label: '불펜 지원 불운', detail: `내가 남긴 주자 ${s.lr}명 가운데 ${s.lrs}명이 들어왔습니다` }) }
  if (s.outs >= 60) { const per9 = ((s.rs ?? 0) / s.outs) * 27; if (per9 <= 3.2) out.push({ score: clamp01((4.4 - per9) / 3), label: '득점 지원 불운', detail: `내가 던지는 동안 팀 득점이 9이닝당 ${per9.toFixed(1)}점입니다` }) }
  return out.sort((a, b) => b.score - a.score)[0] ?? { score: 0, label: '', detail: '' }
}

type Cause = 'body' | 'confidence' | 'pressure' | 'luck' | 'tactic' | 'skill'
type Diagnosis = { cause: Cause; score: number; facts: string; ctx: Record<string, string | number> }
const ORDER: Cause[] = ['body', 'confidence', 'pressure', 'luck', 'tactic', 'skill'] // 우선순위: 체력 → 심리 → 불운 → 전술 → 기술
const SLUMP_AT = 0.5

/** 부진의 원인 여섯 가지에 점수를 매기고, 기준을 넘은 것 가운데 우선순위가 높은 하나를 고른다. 모두 못 넘으면 가장 높은 것 */
export function diagnose(world: World): Diagnosis {
  const me = world.me.playerId, p = world.players[me], st = world.status[me], pitcher = p.position === 'P'
  const luck = luckOf(world), support = supportLuck(world)
  const luckScore = Math.max(luck.score, support.score * 0.5) // 팀 의존 불운은 절반만
  const luckText = luck.score >= support.score * 0.5 ? luck : support
  // 전술: 최근 타순·보직 변경, 불리한 좌우 상대가 이어짐
  const log = stintLog(world).slice(-10)
  const moved = log.filter(e => e.moved).length
  const tactic = clamp01(moved / 3)
  // 기술: 능력치가 최근 내려갔거나(시즌 초 대비), 투수는 숙련도가 낮은 구종을 많이 던짐
  const start = world.me.startRatings, now = pitcher ? p.pitch! : p.bat
  const keys = Object.keys(now) as (keyof typeof now)[]
  const drop = start ? keys.reduce((a, k) => a + Math.max(0, ((start as Record<string, number>)[k] ?? now[k]) - now[k]), 0) / keys.length : 0
  let skill = clamp01(drop / 4)
  if (pitcher) {
    const rep = repertoireOf(p), stat = world.me.pitchStat ?? {}, total = Object.values(stat).reduce((a, s) => a + (s?.n ?? 0), 0) || 1
    const weak = (Object.keys(rep) as PitchType[]).filter(t => rep[t]! < 40).reduce((a, t) => a + (stat[t]?.n ?? 0), 0) / total
    skill = Math.max(skill, clamp01(weak / 0.35))
  }
  const scores: Record<Cause, number> = {
    body: clamp01((st.fatigue - 50) / 40),
    confidence: clamp01(-(st.form ?? 0) / 4),
    pressure: clamp01((st.press ?? 0) / 4),
    luck: luckScore, tactic, skill,
  }
  const over = ORDER.filter(c => scores[c] >= SLUMP_AT)
  const cause = over[0] ?? ORDER.reduce((a, c) => (scores[c] > scores[a] ? c : a), ORDER[0])
  const FACTS: Record<Cause, string> = {
    body: `피로가 ${Math.round(st.fatigue)}까지 쌓여 몸이 무겁습니다.`,
    confidence: `자신감이 ${(st.form ?? 0).toFixed(1)}까지 떨어졌습니다. 결과가 평소 기대보다 계속 나쁘게 나옵니다.`,
    pressure: `부담감이 ${(st.press ?? 0).toFixed(1)}까지 올라 승부처에서 힘이 들어갑니다.`,
    luck: luckText.detail ? `${luckText.label}: ${luckText.detail}.` : '타구의 질에 비해 결과가 따라 주지 않습니다.',
    tactic: `최근 ${moved}경기에서 타순이나 보직이 바뀌어 리듬이 흔들렸습니다.`,
    skill: drop >= 1 ? '최근 능력치가 떨어졌습니다. 기본기를 다시 다질 때입니다.' : '던지는 구종 중 덜 익은 공이 많이 쓰이고 있습니다.',
  }
  return { cause, score: scores[cause], facts: FACTS[cause], ctx: { cause, score: Math.round(scores[cause] * 100), label: cause === 'luck' ? luckText.label : '' } }
}

/** 7일마다 한 번: 부진 중이면 가장 큰 원인 하나로 대화를 건다. 상태를 바꾸지 않는다(진단 시각은 대화가 열릴 때 남긴다) */
const SLUMP_GAP = 7, SLUMP_FORM = -2
export function slumpTalks(world: World): Pending[] {
  const st = world.status[world.me.playerId]
  if (world.phase !== 'season' || st.injury || st.il || stintLog(world).length < TALK.minLog) return []
  if (streakOf(st) > SLUMP_FORM || (st.form ?? 0) > SLUMP_FORM) return []
  const last = world.me.diagAt
  if (last !== undefined && absDay(world) - last < SLUMP_GAP) return []
  const d = diagnose(world)
  return [{ topic: `slump.${d.cause}` as Pending['topic'], facts: d.facts, ctx: d.ctx, p: 1 }]
}

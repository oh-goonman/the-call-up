import { levelAt } from '../npc/state'
import type { Level } from '../data/teams'
import { clamp01 } from '../util'
import { earnedRuns } from '../sim/game'
import { npcOf, type NpcRole } from '../npc/state'
import { createRng, hashSeed } from '../sim/rng'
import type { DayReport } from './day'
import { sitsToday, usageOn } from './lineup'
import { TALK } from './rules'
import { clubKey, type GameEntry, type World } from './world'

// hashSeed 값을 그대로 쓰면 끝 글자만 다른 키가 거의 같은 값이 되어 rng를 한 번 거친다
const rngOf = (...parts: (string | number)[]) => createRng(hashSeed(...parts))

export const absDay = (w: World, d = w.dayIndex): number => w.year * 1000 + d

export function roll(world: World, key: string, day: number): number {
  return rngOf(world.seed, 'talk', world.year, day, key).next()
}

export function persona(world: World, role: NpcRole, teamId = world.me.teamId): { patience: number; firm: number } {
  const at = role === 'manager' ? levelAt(world, teamId) : 'MLB'
  return personaAt(world, role, teamId, at)
}
export function personaAt(world: World, role: NpcRole, teamId: string, level: Level): { patience: number; firm: number } {
  const rng = rngOf(world.seed, 'persona', teamId, role, ...(level === 'MLB' ? [] : [level]))
  return { patience: rng.next(), firm: rng.next() }
}

export const trustHigh = (world: World, role: NpcRole): boolean =>
  npcOf(world, role).trust >= TALK.trustLine.base + (persona(world, role).firm - 0.5) * TALK.trustLine.firm

export const fireP = (sev: number): number => TALK.fire.base + TALK.fire.span * clamp01(sev)

export function recordGame(world: World, report: DayReport): void {
  for (const g of [report.myGame, report.myGame2]) {
    if (!g || g.post || g.postponed) continue
    const out = g.unavailable && !g.played // 부상·IL 결장은 벤치 기용이 아니다
    const club = clubKey(world.me.teamId, g.level)
    // 조정은 뒤에 지워지므로 그 경기에 걸렸는지를 기록에 남긴다
    const use = usageOn(world, world.clubs[club], world.me.teamId, report.dayIndex)
    const moved = world.players[world.me.playerId].position === 'P' ? use.pen || use.start : use.delta !== 0 || use.to !== undefined
    const declined = !use.sit && !g.started && sitsToday(world, world.me.teamId, report.dayIndex)
    const sat = use.sit || declined
    const forced = use.start && g.started && world.players[world.me.playerId].position !== 'P'
    const entry: GameEntry = {
      ...(sat && { sat: true }), ...((declined || use.refused) && { declined: true }), ...(g.rest && { rest: true }), ...(forced && { forced: true }), ...(moved && { moved: true }),
      ...(out && { out: true }), ...(world.spot?.some(s => s.up === world.me.playerId) && { temp: true }), y: world.year, d: report.dayIndex, club,
      ...(g.halted !== 'suspended' && { score: g.home === world.me.teamId ? [g.homeRuns, g.awayRuns] : [g.awayRuns, g.homeRuns] }),
      played: g.played, started: g.started, slot: g.slot, role: g.role, ...(g.pos && { pos: g.pos }), ...(g.vs && { vs: g.vs }), bat: g.bat, pitch: g.pitch,
    }
    world.me.log = [...(world.me.log ?? []).filter(e => e.y === world.year), entry].slice(-TALK.logLimit)
  }
}

/** 올해 지금 클럽의 기록(오래된 것부터) */
export const clubLog = (world: World): GameEntry[] => {
  const club = clubKey(world.me.teamId, world.me.level)
  return (world.me.log ?? []).filter(e => !e.out && e.y === world.year && e.club === club)
}

/** 마지막으로 지금 클럽에 온 뒤의 기록. 예전에 뛰던 때의 것은 뺀다 */
export function stintLog(world: World): GameEntry[] {
  const club = clubKey(world.me.teamId, world.me.level), log = (world.me.log ?? []).filter(e => !e.out && !e.temp)
  let i = log.length
  while (i > 0 && log[i - 1].y === world.year && log[i - 1].club === club) i--
  return log.slice(i)
}

export function hitWindow(world: World, games: number, log = clubLog(world)): { ab: number; h: number; pa: number; k: number; xbh: number; n: number } {
  const lines = log.flatMap(e => (e.bat && e.bat.ab > 0 ? [e.bat] : [])).slice(-games)
  const sum = { ab: 0, h: 0, pa: 0, k: 0, xbh: 0, n: lines.length }
  for (const b of lines) { sum.ab += b.ab; sum.h += b.h; sum.pa += b.pa; sum.k += b.k; sum.xbh += b.d + b.t + b.hr }
  return sum
}

export function startsWindow(world: World, starts: number, log = clubLog(world)): { n: number; outs: number; r: number; er: number; bb: number; hr: number; recent: { outs: number; r: number }[] } {
  const lines = log.flatMap(e => (e.role === 'SP' && e.pitch ? [e.pitch] : [])).slice(-starts)
  const sum = { n: lines.length, outs: 0, r: 0, er: 0, bb: 0, hr: 0, recent: lines.map(p => ({ outs: p.outs, r: p.r })) }
  for (const p of lines) { sum.outs += p.outs; sum.r += p.r; sum.er += earnedRuns(p); sum.bb += p.bb; sum.hr += p.hr }
  return sum
}

/** today를 주면 그날 기록(더블헤더)을 모두 빼고, 아니면 마지막 기록을 오늘 경기로 본다 */
export function startedRecently(world: World, of: number, today?: number): number {
  const log = stintLog(world), before = today === undefined ? log.slice(0, -1) : log.filter(e => e.d !== today)
  return before.filter(e => !e.sat && !e.forced).slice(-of).filter(e => e.started).length
}

export function benchStreak(world: World): number {
  const latest = stintLog(world).filter(e => !e.sat).reverse()
  const i = latest.findIndex(e => e.started)
  return i < 0 ? latest.length : i
}

/** 야구식 이닝 표기 */
export function inningsText(outs: number): string {
  const whole = Math.floor(outs / 3), frac = outs % 3
  return frac === 0 ? `${whole}이닝` : `${whole ? `${whole} ` : ''}${frac}/3이닝`
}

export function baselineAvg(world: World): number {
  let ab = 0, h = 0
  for (const s of world.me.seasons) if (s.year < world.year) { ab += s.stat.bat.ab; h += s.stat.bat.h }
  return ab >= TALK.baseline.minAb ? h / ab : TALK.baseline.avg
}

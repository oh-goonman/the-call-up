import { ARM_SLOTS, slotFromId, type ArmSlot } from '../src/sim/arm-slot'
import { simulateGame, type TeamGameSide } from '../src/sim/game'
import { randomRepertoire } from '../src/sim/repertoire'
import { createRng, hashSeed } from '../src/sim/rng'
import type { Player } from '../src/sim/types'
import { indoor, makeSide } from '../tests/sim/fixtures'
import { num, sec, table, type Opts, type Pool } from './stats'

// 투구폼: 한 팀 투수 전원에게 폼 하나를 주고(구종도 그 폼에 맞게 다시 고름) 스리쿼터 팀과 겨룬다.
// 폼마다 실점·상대 땅볼 비율, 상대 타선이 모두 좌타일 때와 우타일 때의 실점 차(좌우 상성 폭)를 본다. arm-slot 시험과 같은 방식이다.

export type ArmTask = { kind: 'armslot'; slot: ArmSlot | 'mixed'; league: number; from: number; to: number; oppHand?: 'L' | 'R' }
type ArmResult = { n: number; ra: number; gb: number; bip: number }

const setArm = (s: TeamGameSide, a: ArmSlot | undefined, hand?: 'L' | 'R'): TeamGameSide => {
  const f = (p: Player): Player => ({ ...p, armSlot: a, throws: 'R', repertoire: randomRepertoire(createRng(hashSeed(0, 'r', p.id)), p.pitchStyles!.s5 ?? 'fastball', a ?? slotFromId(p.id)) })
  const bat = (p: Player): Player => (hand ? { ...p, bats: hand } : p)
  return { ...s, lineup: s.lineup.map(x => ({ ...x, player: bat(x.player) })), bench: s.bench.map(bat), startingPitcher: f(s.startingPitcher), bullpen: s.bullpen.map(f) }
}

export function armTask(t: ArmTask): ArmResult {
  const mine = t.slot === 'mixed' ? undefined : t.slot
  const gen = createRng(100 + t.league), hs = setArm(makeSide(gen, 'h', { mean: 50 }), mine), as = setArm(makeSide(gen, 'a', { mean: 50 }), mine && 'three', t.oppHand)
  const out: ArmResult = { n: 0, ra: 0, gb: 0, bip: 0 }
  for (let i = t.from; i < t.to; i++) {
    const home = i % 2 === 0
    const r = simulateGame({ home: home ? hs : as, away: home ? as : hs, weather: indoor, postseason: false }, createRng(t.league * 100000 + i))
    out.n++; out.ra += home ? r.awayRuns : r.homeRuns
    for (const x of [...as.lineup.map(l => l.player), ...as.bench]) { const l = r.batting[x.id]; if (l) { out.gb += l.gb ?? 0; out.bip += (l.gb ?? 0) + (l.ld ?? 0) + (l.fb ?? 0) } }
  }
  return out
}

export async function runArmSlot(o: Opts, pool: Pool): Promise<void> {
  const leagues = num(o, 'leagues', 24), games = num(o, 'games', 400), hand = num(o, 'hand-games', 200), t0 = performance.now()
  const tasks = (slot: ArmTask['slot'], g: number, oppHand?: 'L' | 'R') => Array.from({ length: leagues }, (_, l) => ({ kind: 'armslot' as const, slot, league: l, from: 0, to: g, oppHand }))
  const sum = (rs: ArmResult[]) => rs.reduce((a, b) => ({ n: a.n + b.n, ra: a.ra + b.ra, gb: a.gb + b.gb, bip: a.bip + b.bip }))
  const slots = [...ARM_SLOTS, 'mixed'] as const
  const res = await pool.run<ArmResult>([
    ...slots.flatMap(s => tasks(s, games)),
    ...ARM_SLOTS.flatMap(s => [...tasks(s, hand, 'L'), ...tasks(s, hand, 'R')]),
  ])
  const take = (k: number) => sum(res.slice(k * leagues, (k + 1) * leagues))
  const main = Object.fromEntries(slots.map((s, i) => [s, take(i)]))
  const ra = (r: ArmResult) => r.ra / r.n
  const rows = [['폼', '실점/경기', '스리쿼터 대비', '상대 땅볼%', '좌타−우타 실점']]
  slots.forEach(s => {
    const r = main[s], k = ARM_SLOTS.indexOf(s as ArmSlot)
    const gap = k < 0 ? '' : (ra(take(slots.length + 2 * k)) - ra(take(slots.length + 2 * k + 1))).toFixed(3)
    rows.push([s, ra(r).toFixed(3), `${((ra(r) / ra(main.three) - 1) * 100).toFixed(1)}%`, (100 * r.gb / r.bip).toFixed(1), gap])
  })
  console.log(table(rows))
  console.log(`\n리그 ${leagues}개 × ${games}경기(좌우 비교는 ${hand}경기) · ${sec(performance.now() - t0)}`)
  console.log('시험 기준: 폼마다 실점은 스리쿼터의 ±3% 안, 땅볼은 팔이 낮을수록 많고, 좌우 실점 차도 팔이 낮을수록 크다. 섞인 리그(mixed)는 스리쿼터의 ±1.5% 안')
}

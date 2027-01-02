import { resolvePaPhysics } from '../src/sim/physics/plate'
import { extraInning, newChallenges, type AbsContext, type ChallengeRec } from '../src/sim/physics/challenge'
import { createRng } from '../src/sim/rng'
import type { Player } from '../src/sim/types'
import { indoor, makeSide } from '../tests/support/sim'
import { num, table, type Opts } from './stats'

// ABS 챌린지(아직 경기에는 안 쓴다). 주루를 간단히 만든 이닝을 돌려 남은 횟수가 줄고 채워지는 모습을 본다.

const BASES: Record<string, number> = { BB: 1, HBP: 1, '1B': 1, '2B': 2, '3B': 3, HR: 4 }

type Edit = { bat?: (p: Player) => Player; field?: number }
function run(games: number, e: Edit = {}) {
  const rng0 = createRng(1), rng = createRng(11)
  const sides = Array.from({ length: 8 }, (_, i) => makeSide(rng0, `t${i}`, { mean: 50 }))
  const used: ChallengeRec[] = []
  let teams = 0, out = 0, refills = 0, pas = 0
  for (let g = 0; g < games; g++) {
    const pair = [sides[g % 8], sides[(g + 1 + (g % 7)) % 8]], abs = [newChallenges('mlb')!, newChallenges('mlb')!]
    const score = [0, 0], next = [0, 0], empty = [false, false]
    for (let inning = 1; inning <= 15 && (inning <= 9 || score[0] === score[1]); inning++) {
      if (inning > 9) for (const t of abs) { if (t.left === 0) refills++; extraInning(t) }
      for (const half of [0, 1]) {
        const batting = pair[half], fielding = pair[1 - half]
        let outs = 0, bases: number[] = []
        while (outs < 3 && !(inning >= 9 && half === 1 && score[1] > score[0])) {
          const b = batting.lineup[next[half]++ % 9].player, ctx: AbsContext = { batting: abs[half], fielding: abs[1 - half], inning, diff: score[half] - score[1 - half], runners: bases.length, scoring: bases.some(x => x >= 2), used }
          const r = resolvePaPhysics({ batter: e.bat ? e.bat(b) : b, pitcher: fielding.startingPitcher, defenseFielding: e.field ?? 50, weather: indoor, clutch: false, timesFaced: 2, guessTarget: null, postseason: false, abs: ctx }, rng)
          if ('stopped' in r) continue
          pas++
          const n = BASES[r.outcome]
          if (!n) { outs++; continue }
          bases = [...bases.map(x => x + n), n]
          score[half] += bases.filter(x => x >= 4).length; bases = bases.filter(x => x < 4)
          for (const t of [0, 1]) if (abs[t].left === 0) empty[t] = true
        }
        for (const t of [0, 1]) if (abs[t].left === 0) empty[t] = true
      }
    }
    teams += 2; out += empty.filter(Boolean).length
  }
  return { used, games, teams, out, refills, pas }
}

const pct = (a: number, b: number) => `${(100 * a / (b || 1)).toFixed(1)}%`
const line = (name: string, s: ReturnType<typeof run>, xs: ChallengeRec[]) => [name, (xs.length / s.games).toFixed(2), pct(xs.filter(x => x.success).length, xs.length), (xs.reduce((a, x) => a + Math.abs(x.distance), 0) / (xs.length || 1)).toFixed(1)]
const HEAD = ['', '경기당', '성공', '존 경계에서 평균 거리(cm)']

export async function runAbs(o: Opts): Promise<void> {
  const games = num(o, 'games', 3000), all = run(games)
  console.log(table([HEAD, line('전체', all, all.used), ...(['batter', 'catcher', 'pitcher'] as const).map(by => line({ batter: '타자', catcher: '포수', pitcher: '투수' }[by], all, all.used.filter(x => x.by === by)))]))
  console.log(`\n경기 중 한 번이라도 다 쓴 팀 ${pct(all.out, all.teams)}, 연장에서 다시 받은 횟수 경기당 ${(all.refills / games).toFixed(3)}, 경기당 타석 ${(all.pas / games).toFixed(1)}`)
  console.log('\n눈썰미별(타자는 선구, 포수는 수비력)')
  const rows = [35, 50, 65].flatMap(v => {
    const b = run(games, { bat: p => ({ ...p, bat: { ...p.bat, eye: v } }) }), f = run(games, { field: v })
    return [line(`선구 ${v} 타자`, b, b.used.filter(x => x.by === 'batter')), line(`수비력 ${v} 포수`, f, f.used.filter(x => x.by === 'catcher'))]
  })
  console.log(table([HEAD, ...rows]))
}

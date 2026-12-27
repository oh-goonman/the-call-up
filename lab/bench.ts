import { simulateGame } from '../src/sim/game'
import { createRng } from '../src/sim/rng'
import { indoor } from '../tests/sim/fixtures'
import { MLB_PARKS } from '../src/data/parks-geometry'
import { leagueSides } from './style-variants'
import { num, type Opts } from './stats'

// 엔진 속도 측정: 주 스레드에서 고정된 경기들을 돌려 경기당 시간과 결과 검사합을 낸다.
// 최적화 전후로 검사합이 같아야 결과를 바꾸지 않은 것이다. 프로파일: node --cpu-prof scripts/lab.mjs bench

function checksum(games: number, leagues: number): number {
  let h = 0
  for (let l = 0; l < leagues; l++) {
    const { h: home, a } = leagueSides(l)
    for (let i = 0; i < games; i++) {
      const r = simulateGame({ home: i % 2 ? a : home, away: i % 2 ? home : a, weather: indoor, postseason: false, park: MLB_PARKS[Object.keys(MLB_PARKS)[i % 30]] }, createRng(l * 100000 + i))
      let pitches = 0
      for (const p of Object.values(r.pitching)) pitches += p.pitches
      h = (Math.imul(h ^ (r.homeRuns * 31 + r.awayRuns), 16777619) + pitches) >>> 0
    }
  }
  return h
}

export async function runBench(o: Opts): Promise<void> {
  const games = num(o, 'games', 500), leagues = num(o, 'leagues', 4), reps = num(o, 'reps', 3)
  checksum(50, 1) // 데우기(JIT)
  const times: number[] = []
  let sum = 0
  for (let k = 0; k < reps; k++) {
    const t = performance.now()
    sum = checksum(games, leagues)
    times.push((performance.now() - t) / (games * leagues))
  }
  times.sort((a, b) => a - b)
  console.log(`경기 ${games * leagues}개 × ${reps}회 · 경기당 ${times[0].toFixed(3)}ms (최소) / ${times[times.length >> 1].toFixed(3)}ms (중앙) · 검사합 ${sum.toString(16)}`)
}

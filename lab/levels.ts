// 레벨별 리그 집계(2027시즌의 환경·구장). 엔진을 바꾸거나 환경 배수를 맞출 때 쓴다.
// --engine physics|pitch --games 1500 --env on|off(리그 환경 배수) --levels MLB,AAA
import { envFor, physicsFor } from '../src/career/env'
import { LEVEL_MEAN } from '../src/career/generate'
import { LEVELS, TEAMS, type Level } from '../src/data/teams'
import { simulateGame, type GameInput } from '../src/sim/game'
import { createRng } from '../src/sim/rng'
import { indoor, makeSide } from '../tests/support/sim'
import { list, num, table, type Opts } from './stats'

type Sum = Record<string, number>
const add = (to: Sum, from: object) => { for (const [k, v] of Object.entries(from)) if (typeof v === 'number') to[k] = (to[k] ?? 0) + v }

export function levelStats(level: Level, games: number, extra: Partial<GameInput> = {}, env = true) {
  const rng = createRng(2027), sides = TEAMS.map(t => makeSide(rng, t.id, { mean: LEVEL_MEAN[level] }))
  const bat: Sum = {}, pit: Sum = {}, fld: Sum = {}
  let runs = 0
  for (let i = 0; i < games; i++) {
    const home = sides[i % 30], away = sides[(i + 1 + (i % 29)) % 30]
    const g = simulateGame({
      home, away, weather: indoor, postseason: false, level, ...physicsFor(level, home.teamId),
      ...(env && { env: envFor(1, 2027, level, home.teamId, extra.engine) }), running: level === 'MLB' ? undefined : { speed: LEVEL_MEAN[level] }, ...extra,
    } as GameInput, rng)
    runs += g.homeRuns + g.awayRuns
    for (const l of Object.values(g.batting)) add(bat, l)
    for (const l of Object.values(g.pitching)) add(pit, l)
    for (const f of Object.values(g.fielding ?? {})) for (const l of Object.values(f)) add(fld, l)
  }
  const pa = bat.pa, pct = (a = 0) => (100 * a) / pa, per = (a = 0) => a / games / 2
  return {
    'K%': pct(bat.k), 'BB%': pct(bat.bb), 'HBP%': pct(bat.hbp), 'HR%': pct(bat.hr), '2B%': pct(bat.d), '3B%': pct(bat.t),
    타율: bat.h / bat.ab, BABIP: (bat.h - bat.hr) / (bat.ab - bat.k - bat.hr + (bat.sf ?? 0)),
    'GB%': (100 * bat.gb) / (bat.gb + bat.ld + bat.fb), 'LD%': (100 * bat.ld) / (bat.gb + bat.ld + bat.fb), 'FB%': (100 * bat.fb) / (bat.gb + bat.ld + bat.fb),
    득점: runs / games / 2, 병살: per(bat.gidp), 희플: per(bat.sf), 도루: per(bat.sb), 도실: per(bat.cs), 실책: per(bat.e ?? fld.e), 폭투: per(pit.wp), 보크: per(pit.bk),
    '투구/타석': pit.pitches / pit.bf, '아웃/기대': fld.out / (fld.xo || 1), 'wOBA/기대': bat.ww / (bat.xw || 1),
  }
}

export async function runLevels(o: Opts): Promise<void> {
  const games = num(o, 'games', 1500), levels = (list(o, 'levels') as Level[] | undefined) ?? [...LEVELS]
  const extra = o.engine ? { engine: o.engine } as Partial<GameInput> : {}
  const rows = levels.map(l => [l, levelStats(l, games, extra, o.env !== 'off')] as const)
  const keys = Object.keys(rows[0][1]) as (keyof ReturnType<typeof levelStats>)[]
  console.log(table([['', ...rows.map(r => r[0])], ...keys.map(k => [k, ...rows.map(r => r[1][k].toFixed(k === '타율' || k === 'BABIP' ? 3 : 2))])]))
}

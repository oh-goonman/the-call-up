import { leagueOf } from '../src/career/intl/leagues'
import { selectRosters, type Tournament } from '../src/career/intl/roster'
import { HOME_LEAGUES } from '../src/career/rules'
import { clubKey, createWorld, type World } from '../src/career/world'
import { TEAMS, type Nationality } from '../src/data/teams'
import { hitterInput } from '../tests/support/career'
import { num, sec, table, type Opts, type Pool } from './stats'

// 국가대표 명단의 출신: 월드를 만들어 두 대회 명단을 뽑고, 나라마다 메이저·마이너·자국 리그·다른 나라 리그·임시(모자라 만든 선수)를 센다.
// 실제 명단(WBC 2026, 프리미어12 2024, 위키백과 집계)과 나란히 본다.

const KINDS = ['mlb', 'milb', 'home', 'foreign', 'temp'] as const
type Kind = (typeof KINDS)[number]
export type IntlRostersTask = { kind: 'intlRosters'; seed: number; years: number }
export type IntlRostersResult = Record<Tournament, Partial<Record<Nationality, Record<Kind, number>>>>

// 실제(메이저 / 마이너 / 자국 리그 / 다른 나라 리그). 프리미어12는 메이저 구단 소속을 마이너로 센다(40인은 못 나온다)
const REAL: Record<Tournament, Partial<Record<Nationality, [number, number, number, number]>>> = {
  wbc: { USA: [29, 0, 0, 0], JPN: [8, 0, 22, 0], KOR: [4, 2, 24, 0], TPE: [1, 6, 17, 4], DOM: [27, 0, 0, 3], VEN: [23, 5, 0, 3], PUR: [13, 9, 0, 2], CUB: [1, 5, 8, 9],
    MEX: [17, 4, 7, 0], CAN: [14, 7, 0, 4], PAN: [5, 9, 2, 10], COL: [1, 10, 5, 10], NCA: [2, 6, 17, 2], AUS: [1, 4, 16, 6], NED: [4, 11, 4, 4], ITA: [19, 8, 4, 0], CZE: [0, 0, 22, 1] },
  premier12: { JPN: [0, 0, 28, 0], KOR: [0, 0, 28, 0], TPE: [0, 2, 26, 0], MEX: [0, 4, 19, 1], CUB: [0, 2, 15, 9], VEN: [0, 6, 5, 15], DOM: [0, 7, 4, 4], PUR: [0, 15, 0, 1],
    PAN: [0, 7, 0, 8], USA: [0, 18, 0, 3], NED: [0, 5, 10, 10], AUS: [0, 7, 14, 2] },
}

function classify(world: World, nation: Nationality, id: string, temps: Set<string>): Kind {
  const lg = leagueOf(world, id)
  if (lg) return HOME_LEAGUES[nation]?.find(l => l.league === lg)?.home ? 'home' : 'foreign'
  if (temps.has(id)) return 'temp'
  return TEAMS.some(t => world.clubs[clubKey(t.id, 'MLB')].includes(id)) ? 'mlb' : 'milb'
}

export function intlRostersTask(t: IntlRostersTask): IntlRostersResult {
  const out = {} as IntlRostersResult
  for (const kind of ['wbc', 'premier12'] as Tournament[]) {
    const w = createWorld({ seed: t.seed, me: hitterInput })
    const { rosters, temps } = selectRosters(w, kind), set = new Set(temps)
    out[kind] = {}
    for (const [nation, ids] of Object.entries(rosters) as [Nationality, string[]][]) {
      const c = Object.fromEntries(KINDS.map(k => [k, 0])) as Record<Kind, number>
      for (const id of ids) c[classify(w, nation, id, set)]++
      out[kind][nation] = c
    }
  }
  return out
}

export async function runIntlRosters(o: Opts, pool: Pool): Promise<void> {
  const seeds = num(o, 'seeds', pool.workers), seed = num(o, 'seed', 1), t0 = performance.now()
  const res = await pool.run<IntlRostersResult>(Array.from({ length: seeds }, (_, i) => ({ kind: 'intlRosters', seed: seed + i, years: 0 })))
  for (const kind of ['wbc', 'premier12'] as Tournament[]) {
    console.log(`\n${kind === 'wbc' ? 'WBC' : '프리미어12'}: 게임(월드 ${seeds}개 평균) / 실제`)
    const rows = [['나라', '메이저', '마이너', '자국 리그', '다른 리그', '임시']]
    for (const nation of Object.keys(res[0][kind]) as Nationality[]) {
      const avg = (k: Kind) => res.reduce((s, r) => s + (r[kind][nation]?.[k] ?? 0), 0) / seeds
      const real = REAL[kind][nation]
      rows.push([nation, ...KINDS.slice(0, 4).map((k, i) => `${avg(k).toFixed(1)}${real ? ` / ${real[i]}` : ''}`), avg('temp').toFixed(1)])
    }
    console.log(table(rows))
  }
  console.log(`\n${sec(performance.now() - t0)}`)
}

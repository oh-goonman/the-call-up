import type { Nationality } from '../../data/teams'
import { createRng, hashSeed, normal, randInt, type Rng } from '../../sim/rng'
import type { Player, Position } from '../../sim/types'
import { generatePlayer } from '../generate'
import { overall } from '../overall'
import { ageDrift, aiRetires } from '../growth'
import { HITTER_SLOTS, HOME_LEAGUES } from '../rules'
import type { World } from '../world'

/**
 * 국가대표 후보가 되는 리그 선수(KBO·NPB·CPBL…). 메이저 구단 소속이 아니라 world.players 밖(world.leagues)에 둔다.
 * 대표팀에 뽑히면 그 대회 동안만 world.players에 복사하고(임시 선수와 같다) 대회가 끝나면 지운다. id는 그대로라 다음 대회에도 같은 선수다.
 */
export type LeaguePlayer = Player & { league: string }

/** 리그 안 i번째 선수의 포지션: 짝수는 투수, 홀수는 대표팀 야수 자리(HITTER_SLOTS)를 차례로 돈다. 대표팀 자리 구성을 채울 수 있게 */
const positionAt = (i: number): Position => (i % 2 === 0 ? 'P' : HITTER_SLOTS[((i - 1) / 2) % HITTER_SLOTS.length])

/** 그 리그의 선수 한 명. 나이는 21~35세, 신인이면 20~22세 */
function leaguePlayer(rng: Rng, world: World, nation: Nationality, league: string, mean: number, used: Set<string>, position: Position, rookie = false): LeaguePlayer {
  const p = generatePlayer(rng, { level: 'AAA', position, nationality: nation, mean: mean - (rookie ? 4 : 0), usedNames: used })
  let id = `lg-${p.id}`, n = 1
  while (world.players[id] || world.leagues?.some(x => x.id === id)) id = `lg-${p.id}-${n++}`
  return { ...p, id, age: rookie ? randInt(rng, 20, 22) : randInt(rng, 21, 35), league }
}

/** 리그 선수가 없으면(새 월드의 첫 대회, 옛 저장) 시드로 만든다. 월드 난수를 쓰지 않는다 */
export function ensureLeagues(world: World): LeaguePlayer[] {
  if (world.leagues) return world.leagues
  const rng = createRng(hashSeed(world.seed, 'leagues')), used = new Set(Object.values(world.players).map(p => p.name)), out: LeaguePlayer[] = []
  world.leagues = out
  for (const [nation, leagues] of Object.entries(HOME_LEAGUES) as [Nationality, NonNullable<(typeof HOME_LEAGUES)[Nationality]>][])
    for (const { league, mean, size } of leagues) for (let i = 0; i < size; i++) out.push(leaguePlayer(rng, world, nation, league, mean, used, positionAt(i)))
  return out
}

/** 한 해: 나이를 먹고 나이 효과만큼 능력치가 바뀌며, 은퇴한 선수는 같은 리그 신인으로 채운다. 리그 선수가 아직 없으면 하지 않는다 */
export function ageLeagues(world: World): void {
  if (!world.leagues) return
  const rng = createRng(hashSeed(world.seed, 'leagues', world.year)), used = new Set([...Object.values(world.players), ...world.leagues].map(p => p.name))
  const clamp = (v: number) => Math.max(20, Math.min(80, v))
  world.leagues = world.leagues.map(p => {
    p.age++
    for (const r of Object.keys(p.bat) as (keyof Player['bat'])[]) p.bat[r] = clamp(Math.round(p.bat[r] + ageDrift(p.age, r) + normal(rng, 0, 1)))
    if (p.pitch) for (const r of Object.keys(p.pitch) as (keyof NonNullable<Player['pitch']>)[]) p.pitch[r] = clamp(Math.round(p.pitch[r] + ageDrift(p.age, r) + normal(rng, 0, 1)))
    if (!aiRetires(rng, p)) return p
    const spec = HOME_LEAGUES[p.nationality]?.find(l => l.league === p.league)
    return spec ? leaguePlayer(rng, world, p.nationality, p.league, spec.mean, used, p.position, true) : p   // 같은 포지션 신인
  })
}

/** 리그를 떠난 선수(포스팅) 자리를 채울 같은 리그·같은 포지션 신인 */
export function leagueRookie(rng: Rng, world: World, gone: LeaguePlayer): LeaguePlayer {
  const spec = HOME_LEAGUES[gone.nationality]?.find(l => l.league === gone.league)
  const used = new Set([...Object.values(world.players), ...(world.leagues ?? [])].map(p => p.name))
  return leaguePlayer(rng, world, gone.nationality, gone.league, spec?.mean ?? 40, used, gone.position, true)
}

/** 포스팅으로 나갔다가 계약하지 못한 선수가 자국 리그로 돌아간다: 그 리그의 같은 포지션 최약체와 바뀐다 */
export function backToLeague(world: World, p: Player): void {
  const home = HOME_LEAGUES[p.nationality]?.find(l => l.home)
  if (!home || !world.leagues) return
  const same = world.leagues.filter(x => x.nationality === p.nationality && x.league === home.league && x.position === p.position)
  const weakest = same.length ? same.reduce((a, b) => (overall(b) < overall(a) ? b : a)) : undefined
  world.leagues = [...world.leagues.filter(x => x !== weakest), { ...p, league: home.league }]
}

/** 그 리그 선수의 소속 리그. 리그 선수가 아니면 undefined */
export const leagueOf = (world: World, id: string): string | undefined => world.leagues?.find(p => p.id === id)?.league

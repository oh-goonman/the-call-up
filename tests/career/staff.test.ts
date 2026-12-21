import { DOMAINS, ERAS, frontOf, generateFrontStyle, generateManagerStyle, managerName, managerOf, marketOf, type Era } from '../../src/career/staff'
import { TEAMS } from '../../src/data/teams'
import { npcOf } from '../../src/npc/state'
import { TEAM_BUDGET_K } from '../../src/career/rules'
import { newWorld } from './fixtures'

const SEEDS = Array.from({ length: 400 }, (_, i) => i + 1)

test('시장 규모 등급: 예산 상위 두 등급은 big, 하위 두 등급은 small, 나머지는 mid', () => {
  expect(TEAMS.every(t => t.id in TEAM_BUDGET_K)).toBe(true)
  const count = (m: string) => TEAMS.filter(t => marketOf(t.id) === m).length
  expect([count('big'), count('mid'), count('small')]).toEqual([10, 6, 14])
})

test('프런트 성향: 큰 시장은 빅마켓형, 작은 시장은 스몰마켓형이 절반, 중간 시장에는 시장형이 없다', () => {
  const share = (market: 'big' | 'mid' | 'small', style: string) => {
    const teams = TEAMS.filter(t => marketOf(t.id) === market)
    const n = SEEDS.length * teams.length
    return SEEDS.flatMap(s => teams.map(t => generateFrontStyle(s, t.id))).filter(x => x === style).length / n
  }
  expect(share('big', 'bigMarket')).toBeGreaterThan(0.45); expect(share('big', 'bigMarket')).toBeLessThan(0.55)
  expect(share('small', 'smallMarket')).toBeGreaterThan(0.45); expect(share('small', 'smallMarket')).toBeLessThan(0.55)
  expect(share('mid', 'bigMarket') + share('mid', 'smallMarket')).toBe(0)
  expect(share('big', 'smallMarket') + share('small', 'bigMarket')).toBe(0)
  for (const s of ['winNow', 'rebuild', 'develop', 'data', 'traditional']) expect(share('mid', s)).toBeGreaterThan(0.17)
})

test('감독 성향: 분야마다 각 성향이 3분의 1이고, 두 분야가 같은 성향일 확률은 약 37.5%', () => {
  const all = SEEDS.flatMap(s => TEAMS.map(t => generateManagerStyle(s, t.id, 1)))
  for (const d of DOMAINS) for (const e of ERAS) {
    const p = all.filter(m => m[d] === e).length / all.length
    expect(p, `${d}:${e}`).toBeGreaterThan(0.31); expect(p, `${d}:${e}`).toBeLessThan(0.36)
  }
  const same = all.filter(m => m.order === m.pitching).length / all.length
  expect(same).toBeGreaterThan(0.355); expect(same).toBeLessThan(0.395)
})

test('후임 감독은 해임된 감독의 성향을 덜 따른다', () => {
  let repeat = 0, total = 0, plain = 0
  for (const s of SEEDS) for (const t of TEAMS) {
    const prev = generateManagerStyle(s, t.id, 1), next = generateManagerStyle(s, t.id, 2, prev), free = generateManagerStyle(s, t.id, 2)
    for (const d of DOMAINS) { total++; repeat += Number(next[d] === prev[d]); plain += Number(free[d] === prev[d]) }
  }
  expect(repeat / total).toBeLessThan(plain / total) // 이전 성향을 따를 확률이 낮아진다
  expect(repeat / total).toBeGreaterThan(0.15)
})

test('같은 시드·구단·순번이면 항상 같고, 구단·순번이 다르면 달라진다', () => {
  expect(generateManagerStyle(7, 'LAD', 1)).toEqual(generateManagerStyle(7, 'LAD', 1))
  expect(generateFrontStyle(7, 'LAD')).toBe(generateFrontStyle(7, 'LAD'))
  const variety = new Set(SEEDS.map(s => JSON.stringify(generateManagerStyle(s, 'LAD', 1)))).size
  expect(variety).toBeGreaterThan(12)
  expect(SEEDS.some(s => JSON.stringify(generateManagerStyle(s, 'LAD', 1)) !== JSON.stringify(generateManagerStyle(s, 'LAD', 2)))).toBe(true)
})

test('월드에서 프런트·감독은 처음 부를 때 만들어지고 다시 불러도 같으며, 감독 이름은 감독 NPC 이름이다', () => {
  const w = newWorld(1), team = w.me.teamId
  expect(Object.keys(w.fronts!)).toHaveLength(30); expect(w.managers).toEqual({}) // 프런트는 새 게임의 연봉을 정할 때 만들어지고, 감독은 처음 부를 때 만든다
  const f = frontOf(w, team), m = managerOf(w, team) // 프런트는 이미 만들어져 있다
  expect(f).toEqual({ style: generateFrontStyle(w.seed, team), since: w.year })
  expect(m).toMatchObject({ n: 1, since: w.year }); expect(m.style).toEqual(generateManagerStyle(w.seed, team, 1))
  expect(frontOf(w, team)).toBe(f); expect(managerOf(w, team)).toBe(m)
  expect(managerName(w, team)).toBe(npcOf(w, 'manager', team).name)
  expect(ERAS.includes(m.style.order as Era)).toBe(true)
  const clone = JSON.parse(JSON.stringify(w)) // 저장해도 그대로
  expect(clone.fronts[team]).toEqual(f); expect(clone.managers[team]).toEqual(m)
})

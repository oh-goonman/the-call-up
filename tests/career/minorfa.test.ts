import { ruleDecisions } from '../../src/career/decisions'
import { respondChoice } from '../../src/career/choices'
import { runMinorFa, minorFaEligible } from '../../src/career/minorfa'
import { sign } from '../../src/career/negotiation'
import { moveMe } from '../../src/career/offseason'
import { faOffers } from '../../src/career/my-contract'
import { removeFromForty, rosterProblems } from '../../src/career/roster'
import { MIN_SALARY_K } from '../../src/career/rules'
import { clubOf, type World } from '../../src/career/world'
import { TEAMS } from '../../src/data/teams'
import { newWorld, nextWeek } from './fixtures'

const sizes = (w: World) => Object.fromEntries(Object.entries(w.clubs).map(([k, ids]) =>
  [k, ids.map(id => w.players[id].position).sort().join()]))

/** 내 선수를 마이너 FA 자격자로 만들고 비시즌 3주차에 둔다. */
function mine() {
  const w = newWorld(1), me = w.me.playerId
  for (const t of TEAMS) removeFromForty(w, t.id, me)
  w.status[me].proSeasons = 9; w.status[me].minorContract!.seasonsLeft = 0
  w.phase = 'offseason'; w.offseasonWeek = 4
  return { w, me, club: clubOf(w, me) }
}

test('대상자 일부가 팀을 옮기고 인원·rosterProblems 불변, 내 선수는 안 옮긴다', () => {
  const { w, me, club } = mine()
  const eligible = Object.keys(w.players).filter(id => id !== me && minorFaEligible(w, id))
  const before = Object.fromEntries(eligible.map(id => [id, clubOf(w, id)])), shape = sizes(w), rng = w.rngState
  for (const id of eligible) w.status[id].contract = { salaryK: 100, yearsLeft: 0, minor: true }
  const { moved } = runMinorFa(w)
  const gone = eligible.filter(id => clubOf(w, id) !== before[id])
  expect(moved).toBeGreaterThan(0)
  expect(moved).toBe(gone.length)
  expect(moved).toBeLessThan(eligible.length)
  for (const id of eligible) {
    expect(clubOf(w, id).split(':')[1]).toBe(before[id].split(':')[1])
    expect(w.status[id].contract === null).toBe(gone.includes(id))
  }
  expect(clubOf(w, me)).toBe(club)
  expect(sizes(w)).toEqual(shape)
  expect(rosterProblems(w)).toEqual([])
  expect(w.rngState).toBe(rng)
})

test('내 선수 대상이면 3주차에 선택지, 거부하면 남고 수락하면 FA 제안', async () => {
  const { w, club } = mine()
  const events = await nextWeek(w, ruleDecisions)
  expect(w.me.choice).toEqual({ kind: 'minorFA' })
  expect(events).toContainEqual({ kind: 'consent', text: '마이너 FA 자격이 생겼습니다. 답하지 않으면 팀에 남습니다' })
  expect(clubOf(w, w.me.playerId)).toBe(club) // 선택 대기 중에는 룰5 지명도 없다

  const stay = structuredClone(w)
  respondChoice(stay, false)
  expect(stay.me).toMatchObject({ choice: null, freeAgent: false })
  expect(clubOf(stay, stay.me.playerId)).toBe(club)

  const p = w.players[w.me.playerId]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 70 // 제안이 올 만한 실력
  respondChoice(w, true)
  expect(w.me).toMatchObject({ choice: null, freeAgent: true })
  expect(w.status[w.me.playerId].contract).toEqual({ salaryK: MIN_SALARY_K, yearsLeft: 1 })
  expect(faOffers(w).length).toBeGreaterThan(0)
  expect(faOffers(w).every(t => t.deadlineWeek === 19)).toBe(true)
})

test('답하지 않고 5주차까지 넘기면 남고 choice null', async () => {
  const { w, club } = mine()
  while (w.phase === 'offseason') await nextWeek(w, ruleDecisions)
  expect(w.phase).toBe('season')
  expect(w.me).toMatchObject({ choice: null, freeAgent: false })
  expect(clubOf(w, w.me.playerId).split(':')[0]).toBe(club.split(':')[0]) // 레벨은 시즌 배정에서 달라질 수 있다
})

test('3주차에 룰5·마이너 FA가 돌고 시즌이 시작된다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = 4
  const events = []
  while (w.phase === 'offseason') events.push(...await nextWeek(w, ruleDecisions))
  const picked = Object.keys(w.status).filter(id => w.status[id].rule5)
  expect(picked.length).toBeGreaterThan(0)
  const ours = picked.filter(id => [clubOf(w, id).split(':')[0], w.status[id].rule5!.from].includes(w.me.teamId))
  expect(events.filter(e => e.text.startsWith('룰5 지명'))).toHaveLength(ours.length)
  expect(w.news.some(n => n.text.startsWith('마이너 FA:'))).toBe(true)
  expect(w.phase).toBe('season')
  expect(rosterProblems(w)).toEqual([])
})

test('내 선수가 룰5로 지명되면 trade 이벤트', async () => {
  const w = newWorld(1), me = w.me.playerId, from = w.me.teamId
  for (const s of Object.values(w.status)) s.proSeasons = 0
  const star = TEAMS.flatMap(t => w.clubs[`${t.id}:MLB`]).map(id => w.players[id]).find(p => p.position === w.players[me].position)!
  for (const t of TEAMS) removeFromForty(w, t.id, me)
  w.players[me] = { ...structuredClone(star), id: me, age: 24 }
  w.status[me].proSeasons = 4 // 룰5는 되고 마이너 FA(6)는 아직
  w.phase = 'offseason'; w.offseasonWeek = 4
  w.forty[from] = w.forty[from].filter(id => w.clubs[`${from}:MLB`].includes(id)) // 보호에서 밀리게: 마이너 슬롯 없음
  const events = await nextWeek(w, ruleDecisions)
  expect(w.me.teamId).not.toBe(from)
  expect(events.some(e => e.kind === 'trade' && e.text.startsWith('룰5 지명'))).toBe(true)
})

test('선택 대기 중에 새 계약을 맺거나 MLB에 오르면 마이너 FA 선택은 사라진다', async () => {
  const { w } = mine()
  await nextWeek(w, ruleDecisions)
  expect(w.me.choice).toEqual({ kind: 'minorFA' })
  const promoted = structuredClone(w)
  sign(w, { kind: 'extension', teamId: w.me.teamId, round: 0, state: 'open', terms: { years: 3, salaryK: 2000 }, history: [], deadlineWeek: 5 }, { years: 3, salaryK: 2000 }, '연장 계약')
  expect(w.me.choice).toBeNull()
  while (promoted.me.level !== 'MLB') moveMe(promoted, ({ ROK: 'A', A: 'A+', 'A+': 'AA', AA: 'AAA', AAA: 'MLB' } as const)[promoted.me.level])
  expect(promoted.me.choice).toBeNull()
})

test('마이너 FA를 선언하고 4주차를 넘겨도 제안이 있으면 관심 구단 없음 경고가 없다', async () => {
  const { w } = mine()
  await nextWeek(w, ruleDecisions)
  const p = w.players[w.me.playerId]
  for (const k of Object.keys(p.bat) as (keyof typeof p.bat)[]) p.bat[k] = 70
  respondChoice(w, true)
  w.offseasonWeek = 10
  const events = await nextWeek(w, ruleDecisions)
  const n = faOffers(w).length
  expect(n).toBeGreaterThan(0)
  expect(events.some(e => e.text.startsWith('지금 관심을 보이는 구단이 없습니다'))).toBe(false)
  expect(events.some(e => e.text.includes(`${n}개 구단이 마지막 FA 제안`))).toBe(true)
})

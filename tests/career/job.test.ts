import { orderRole, shownJob } from '../../src/career/job'
import { rotationOf } from '../../src/career/lineup'
import { queueChat } from '../../src/career/chat'
import { clubKey } from '../../src/career/world'
import { roleChips } from '../../src/ui/format'
import { newWorld } from './fixtures'

const entry = (w: ReturnType<typeof newWorld>, d: number, slot: number | null, sat = false) => ({ y: w.year, d, club: clubKey(w.me.teamId, w.me.level), played: slot !== null, started: slot !== null, slot, pos: slot ? 'SS' as const : undefined, role: null, bat: null, pitch: null, ...(sat && { sat: true as const }) })
/** 감독 면담을 마친 상태: 지금 팀·레벨의 방침이 있다 */
const met = (w: ReturnType<typeof newWorld>) => { w.me.role = { role: 'ready', plan: 'play', teamId: w.me.teamId, level: w.me.level, year: w.year, day: 0, trend: 0, standing: 0 } as never; return w }
const pitcher = (seed = 1) => met(newWorld(seed, { position: 'P', pitchStyles: { s1: 'power', s2: 'aggressive', s3: 'strikeout' } }))

test('타순 역할명: 1번 리드오프, 2번 테이블세터, 3~5번 클린업트리오, 6~9번 하위 타선', () => {
  expect([1, 2, 3, 4, 5, 6, 9].map(orderRole)).toEqual(['리드오프', '테이블세터', '클린업트리오', '클린업트리오', '클린업트리오', '하위 타선', '하위 타선'])
})

test('타자의 보직: 가장 자주 선발로 나간 타순의 역할명, 선발이 드물면 벤치 요원, 기록이 없으면 -', () => {
  const w = met(newWorld(1))
  expect(shownJob(w)).toBeUndefined() // 기록 없음
  w.me.log = [3, 3, 2, 3, 2].map((slot, d) => entry(w, d, slot))
  expect(shownJob(w)).toBe('클린업트리오')
  w.me.log = [1, 1, 2, 2].map((slot, d) => entry(w, d, slot)) // 같으면 가장 최근
  expect(shownJob(w)).toBe('테이블세터')
  w.me.log = [...[7, 7, 7].map((slot, d) => entry(w, d, slot)), entry(w, 3, null), entry(w, 4, 1, true)] // 벤치·쉰 날은 비중에서 쉰 날만 뺀다
  expect(shownJob(w)).toBe('하위 타선')
  w.me.log = [...Array.from({ length: 9 }, (_, d) => entry(w, d, null)), entry(w, 9, 4)] // 10경기 중 선발 1경기
  expect(shownJob(w)).toBe('벤치 요원')
})

test('투수의 보직: 선발 여부를 먼저 보고, 불펜은 알린 보직 또는 불펜투수(미정)', () => {
  const w = pitcher(8); w.phase = 'season'
  const key = clubKey(w.me.teamId, w.me.level), inRot = rotationOf(w, w.clubs[key]).some(p => p.id === w.me.playerId)
  w.me.penTold = { club: key, role: 'closer' } // 옛 불펜 보직 기록이 남아 있어도
  expect(shownJob(w)).toBe(inRot ? '선발 투수' : '클로저')
  delete w.me.penTold
  expect(shownJob(w)).toBe(inRot ? '선발 투수' : '불펜투수(미정)')
})

test('감독이 알리기 전에는 보직이 보이지 않고, 알린 뒤에 나온다', () => {
  const hit = met(newWorld(1)); hit.me.log = [3, 3, 3].map((slot, d) => entry(hit, d, slot))
  expect(shownJob(hit)).toBeTruthy()
  queueChat(hit, 'meet.team', '면담')
  expect(shownJob(hit)).toBeUndefined() // 면담을 확인하기 전
  const w = pitcher(1), key = clubKey(w.me.teamId, w.me.level)
  w.phase = 'season'; w.pen = { [key]: { year: w.year, day: 0, roles: { [w.me.playerId]: 'closer' }, prev: {} } }
  if (rotationOf(w, w.clubs[key]).some(p => p.id === w.me.playerId)) return // 이 시드가 선발이면 해당 없음
  expect(shownJob(w)).toBe('불펜투수(미정)') // 배정은 받았지만 아직 알리지 않음
  w.me.penTold = { club: key, role: 'closer' }
  expect(shownJob(w)).toBe('클로저')
  w.pen[key].roles[w.me.playerId] = 'setup'
  expect(shownJob(w)).toBe('클로저') // 새 보직은 알리기 전까지 이전에 알린 보직
  queueChat(w, 'usage.pen', '바뀜', { oldRole: 'closer', newRole: 'setup', move: 'down' })
  w.me.penTold = { club: key, role: 'setup' }
  expect(shownJob(w)).toBe('클로저') // 통보를 확인하기 전
  w.me.chats = []
  expect(shownJob(w)).toBe('셋업맨')
})

test('부상·FA는 투수와 타자 모두 보이지 않는다', () => {
  const hit = newWorld(1); hit.me.log = [3, 3, 3].map((slot, d) => entry(hit, d, slot))
  hit.status[hit.me.playerId].injury = { name: '염좌', daysLeft: 5, spec: { name: '염좌', severity: 'minor', minDays: 3, maxDays: 7 } as never }
  expect(shownJob(hit)).toBeUndefined()
  const fa = newWorld(1); fa.me.log = [3, 3, 3].map((slot, d) => entry(fa, d, slot)); fa.me.freeAgent = true
  expect(shownJob(fa)).toBeUndefined()
  const p = pitcher(8); p.me.freeAgent = true
  expect(shownJob(p)).toBeUndefined()
})

test('하루 화면의 칩 네 개는 늘 보이고, 정해지지 않았거나 알리기 전이면 -', () => {
  expect(roleChips({}, true).map(c => `${c.title}:${c.label}`)).toEqual(['기용 방침:-', '육성 계획:-', '육성 목표:-', '보직:-'])
  expect(roleChips({ role: 'core', job: '리드오프' }, true).map(c => `${c.title}:${c.label}`)).toEqual(['기용 방침:전력 핵심', '육성 계획:-', '육성 목표:-', '보직:리드오프'])
  expect(roleChips({}).length).toBe(0) // 기본 동작(기록 화면 등)은 그대로
})

test('옮긴 뒤 면담 전에는 -, 투수는 새 구단에서 첫 등판이나 보직 통보 전까지 -', () => {
  const hit = met(newWorld(1)); hit.me.log = [3, 3, 3].map((slot, d) => entry(hit, d, slot))
  delete hit.me.role
  expect(shownJob(hit)).toBeUndefined() // 지금 팀·레벨의 방침이 없다(면담 전)
  const w = pitcher(1), key = clubKey(w.me.teamId, w.me.level); w.phase = 'season'
  w.me.log = [{ ...entry(w, 0, null), club: 'old:AA' as never, played: true }] // 옮기기 전 구단에서 던졌다
  expect(shownJob(w)).toBeUndefined()
  w.me.log.push({ ...entry(w, 1, null), played: true }) // 새 구단 첫 등판
  expect(shownJob(w)).toBeTruthy()
  w.me.log = [{ ...entry(w, 0, null), club: 'old:AA' as never, played: true }]; w.me.penTold = { club: key, role: 'closer' }
  expect(shownJob(w)).toBeTruthy() // 보직 통보를 받았다
})

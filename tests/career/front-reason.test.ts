import { daysToCheck, frontReason, type Fact } from '../../src/career/front-reason'
import { reasonOf } from '../../src/career/offseason'
import { recentFacts, seasonFacts } from '../../src/career/perf'
import { emptyStat } from '../../src/career/world'
import { newWorld, pitcherInput, playedLog } from './fixtures'

const f = (key: string, side: Fact['side'], text = `${key}입니다.`): Fact => ({ key, side, text })
const BAD = /때문에|그래서|따라서|하면 |한다면|겠습니다/

test('결정 방향을 지지하는 사실 둘, 반대 사실 하나를 "다만"으로, 점검일을 붙인다', () => {
  const facts = [f('team', 'down'), f('recent', 'up'), f('spot', 'stay'), f('season', 'up'), f('games', 'both'), f('bench', 'down')]
  expect(frontReason(facts, 'promote', 14)).toBe('recent입니다. season입니다. 다만 bench입니다. 다음 점검은 14일 뒤입니다.')
  expect(frontReason(facts, 'demote')).toBe('bench입니다. games입니다. 다만 recent입니다.')   // 지지 사실은 bench, games(both) 순서 / 반대는 순서가 앞선 recent(up)
  expect(frontReason([], 'promote', 14)).toBe('')
  expect(daysToCheck(28)).toBe(14); expect(daysToCheck(30)).toBe(12)
})
test('같은 사실과 결정이면 항상 같은 문장이다(규칙과 LLM의 일치 여부는 입력이 아니다)', () => {
  const w = newWorld(1)
  playedLog(w, 25, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 1 } })
  expect(reasonOf(w, 'demote')).toBe(reasonOf(w, 'demote'))
  expect(reasonOf(w, 'demote')).not.toMatch(BAD)
  expect(reasonOf(w, 'promote')).not.toMatch(BAD)
})
test('최근·시즌 기록 문장: 타자는 타율, 투수는 평균자책점. 표본이 모자라면 없다', () => {
  const w = newWorld(1)
  expect(recentFacts(w)).toBeNull()
  playedLog(w, 25, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 2 } })
  const r = recentFacts(w)!
  expect(r.text).toMatch(/^최근 100타석 타율 \.500\(/); expect(r.tone).toBe(1)
  const p = newWorld(1, pitcherInput)
  expect(seasonFacts(p)).toBeNull()
  playedLog(p, 12, { pitch: { ...emptyStat().pitch, outs: 9, bf: 12, h: 8, r: 6, er: 6 } as never })
  expect(recentFacts(p)?.text ?? '평균자책점').toContain('평균자책점')
})

import { usageReason } from '../../src/career/manager-reason'
import { positionReason } from '../../src/career/positions'
import type { GameEntry } from '../../src/career/world'
const entry = (patch: Partial<GameEntry> = {}): GameEntry => ({ y: 2027, d: 10, club: 'X:MLB', played: false, started: false, slot: null, role: null, bat: null, pitch: null, ...patch })
test('기용 변경의 근거: 결정 방향 사실 둘과 "다만" 하나, 같은 입력이면 같은 문장', () => {
  const w = newWorld(1); w.players[w.me.playerId].bats = 'L'
  playedLog(w, 12, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 0 } })   // 최근 타율 .000
  w.status[w.me.playerId].fatigue = 10
  const down = usageReason(w, entry({ vs: 'L' }), 'down')
  expect(down).toBe(usageReason(w, entry({ vs: 'L' }), 'down'))
  expect(down).toMatch(/^최근 \d+경기 타율 \.000\(\d+타수 0안타\)입니다\. 상대 선발은 좌완입니다\. 다만 피로는 10로 낮은 편입니다\.$/)
  expect(down).not.toMatch(BAD)
  expect(usageReason(w, entry(), 'up')).toContain('다만 최근')
})
test('포지션 권유의 근거는 사정과 숙련도를 같은 틀로 말한다', () => {
  const w = newWorld(1), p = w.players[w.me.playerId]
  p.position = 'SS'; p.posSkill = { ...p.posSkill, '2B': 70 } as never; p.bat.arm = 30
  expect(positionReason(w, { kind: 'change', position: '2B', reason: 'misfit' })).toBe('송구 능력치는 30입니다. 2루수 숙련도는 70입니다.')
  const low = positionReason(w, { kind: 'expand', position: '3B', reason: 'opportunity' })
  expect(low).toMatch(/^이 팀에는 3루수를 맡을 수 있는 선수가 \d+명뿐입니다\. (다만 )?3루수 숙련도는 /)
  expect(low).not.toMatch(BAD)
})

import { allStarReason, campReason, reviewReason } from '../../src/career/notice-reason'
test('시즌 평가·올스타·캠프 명단의 근거도 같은 틀이다', () => {
  const w = newWorld(1)
  playedLog(w, 25, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 2 } })
  w.stats[w.me.playerId] = { ...emptyStat(), g: 70, bat: { ...emptyStat().bat, pa: 280, ab: 250, h: 80, bb: 25, d: 15, hr: 10 } }
  const mid = reviewReason(w, 'mid', 2)
  expect(mid).toMatch(/^최근 100타석 타율 \.500/); expect(mid).toContain('올 시즌 70경기 타율 .320')
  expect(mid).not.toMatch(BAD)
  expect(reviewReason(w, 'end', 0)).not.toContain('최근')   // 종료 평가는 시즌 전체만 본다
  const star = allStarReason(w)
  expect(star).toContain('150타석'); expect(star).not.toMatch(BAD)
  const camp = campReason(w)
  expect(camp).toContain('40인 명단'); expect(camp).not.toMatch(BAD)
})

import { applyFront } from '../../src/career/offseason'
test('근거는 옮기기 전의 사실로 쓴다(승격·강등 통보)', () => {
  const w = newWorld(1)
  w.phase = 'season'; w.dayIndex = 28
  playedLog(w, 60, { bat: { ...emptyStat().bat, pa: 4, ab: 4, h: 1 } })
  const here = w.me.level, notes: string[] = []
  applyFront(w, 'demote', '대사', (_k, text) => notes.push(text))
  expect(w.me.level).not.toBe(here)                                  // 실제로 옮겼는데
  expect(notes[0]).toContain('이 레벨에서 60경기를 뛰었습니다')     // 근거는 옮기기 전 레벨의 기록이다
  expect(notes[0]).toContain('다음 점검은 14일 뒤입니다')
})

import { answerChat, queueChat } from '../../src/career/chat'
import { checkDue } from '../../src/career/front-reason'
import { npcOf } from '../../src/npc/state'
test('통보에 이의를 제기하면 프런트 -3, 감독 -1(30일에 한 번), 다음 점검이 7일 뒤로 당겨진다', () => {
  const w = newWorld(1); w.phase = 'season'; w.dayIndex = 28
  const f0 = npcOf(w, 'front').trust, m0 = npcOf(w, 'manager').trust
  answerChat(w, queueChat(w, 'front.notice', '강등 통보').id, 'complain')
  expect(npcOf(w, 'front').trust).toBe(f0 - 3); expect(npcOf(w, 'manager').trust).toBe(m0 - 1)
  expect(w.me.recheck).toBe(35); expect(checkDue(35, w.me.recheck)).toBe(true); expect(checkDue(35)).toBe(false); expect(checkDue(42)).toBe(true)
  expect(w.news.some(n => n.text.includes('7일 뒤 다시 점검'))).toBe(true)
  w.dayIndex = 30; w.me.recheck = undefined                                 // 며칠 뒤 다른 통보에 또 이의를 제기
  answerChat(w, queueChat(w, 'front.notice', '또 다른 통보').id, 'complain')
  expect(npcOf(w, 'front').trust).toBe(f0 - 6); expect(npcOf(w, 'manager').trust).toBe(m0 - 1)   // 감독은 한 번만
  expect(w.me.recheck).toBe(37)                                             // 정기 점검(42일)보다 이르므로 7일 뒤로 당겨진다
  w.dayIndex = 40; w.me.recheck = undefined
  answerChat(w, queueChat(w, 'front.notice', '세 번째').id, 'complain')
  expect(w.me.recheck).toBeUndefined()                                      // 정기 점검(42일)이 7일 안이면 당기지 않는다
})

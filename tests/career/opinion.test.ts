import { expect, test } from 'vitest'
import { opinionOf } from '../../src/career/opinion'
import { absDay } from '../../src/career/form'
import { addRisk } from '../../src/career/medical'
import { clubKey, type World, myPlayer, myStatus } from '../../src/career/world'
import { npcOf } from '../../src/npc/state'
import { newWorld, pitcherInput, playedLog } from './fixtures'

test('기자를 뺀 네 사람은 생각이 있고, 신뢰도에 따라 말이 달라진다', () => {
  const w = newWorld(1)
  for (const role of ['manager', 'coach', 'medical', 'front'] as const) {
    const seen = [0, 35, 50, 65, 90].map(trust => { npcOf(w, role).trust = trust; return opinionOf(w, role)! })
    expect(new Set(seen).size).toBe(5)
  }
})

test('감독은 기용 빈도를, 코치는 몸 상태와 약점을, FA면 프런트는 할 말이 없다', () => {
  const w = newWorld(1)
  expect(opinionOf(w, 'manager')).toContain('지켜보지 못했')
  playedLog(w, 10); expect(opinionOf(w, 'manager')).toContain('가장 먼저')
  playedLog(w, 10, { started: false, played: false }); expect(opinionOf(w, 'manager')).toContain('벤치')
  w.status[w.me.playerId].fatigue = 80; expect(opinionOf(w, 'coach')).toContain('지쳐')
  w.status[w.me.playerId].fatigue = 0; expect(opinionOf(w, 'coach')).toContain('과제')
  w.me.freeAgent = true; expect(opinionOf(w, 'front')).toContain('계약이 끝난')
})

test('메디컬은 부상, 부상 위험, 피로 순으로 말한다', () => {
  const w = newWorld(1), st = w.status[w.me.playerId]
  expect(opinionOf(w, 'medical')).toContain('이상 없')
  st.fatigue = 65; expect(opinionOf(w, 'medical')).toContain('쌓이고')
  st.fatigue = 85; expect(opinionOf(w, 'medical')).toContain('위험한')
  addRisk(w, 1.5, 3); expect(opinionOf(w, 'medical')).toContain('평소보다')
  st.injury = { name: '햄스트링 염좌', daysLeft: 12, spec: { name: '햄스트링 염좌', severity: 'minor', minDays: 7, maxDays: 14 } }
  expect(opinionOf(w, 'medical')).toContain('햄스트링 염좌: 약 12일')
})

test('투수는 등판 기록으로 말한다', () => {
  const w = newWorld(1, pitcherInput)
  playedLog(w, 10, { role: 'SP' }); expect(opinionOf(w, 'manager')).toContain('선발')
  playedLog(w, 10, { role: 'RP', started: false }); expect(opinionOf(w, 'manager')).toContain('불펜')
})

const injured = (severity: 'minor' | 'moderate' | 'major', daysLeft: number) =>
  ({ name: '어깨 염좌', daysLeft, spec: { name: '어깨 염좌', severity, minDays: 7, maxDays: 60 } })
const bat = (ab: number, h: number, k = 0, hr = 0) => ({ pa: ab, ab, h, d: 0, t: 0, hr, bb: 0, hbp: 0, sf: 0, k, rbi: 0, r: 0 } as never)
const start = (outs: number, r: number, bb = 0, hr = 0) => ({ outs, r, bb, hr, h: 0, k: 0, bf: 30 } as never)
function says(role: 'manager' | 'coach' | 'medical' | 'front', cases: [string, (w: World) => void][], input?: typeof pitcherInput) {
  for (const [text, arrange] of cases) {
    const w = newWorld(1, input)
    arrange(w)
    expect(opinionOf(w, role)).toContain(text)
  }
}
const rate = (w: World, all: number, patch: Record<string, number> = {}) => {
  const r = myPlayer(w).bat as unknown as Record<string, number>
  for (const k of Object.keys(r)) r[k] = patch[k] ?? all
  w.me.startRatings = { ...r }
}

test('감독: 부상, 벤치, 타격 흐름, 연습 포지션', () => {
  says('manager', [
    ['회복할 때까지', w => { myStatus(w).injury = injured('minor', 5) }],
    ['부상자 명단', w => { myStatus(w).il = { sinceDay: 0, minDays: 10, long: false } }],
    ['10경기째 벤치', w => playedLog(w, 10, { started: false, played: false })],
    ['뜨겁', w => playedLog(w, 10, { bat: bat(4, 2) })],
    ['타이밍', w => playedLog(w, 10, { bat: bat(4, 0) })],
    ['제 몫 이상', w => playedLog(w, 30, { bat: bat(4, 2) })],
    ['오래가고', w => playedLog(w, 30, { bat: bat(4, 0) })],
    ['삼진', w => playedLog(w, 15, { bat: bat(4, 1, 2) })],
    ['장타', w => playedLog(w, 20, { bat: bat(4, 1) })],
    ['유격수 연습', w => { playedLog(w, 3); myStatus(w).practice = ['SS'] }],
  ])
})

test('감독: 선발 투수의 최근 흐름과 제구', () => {
  says('manager', [
    ['흔들리고', w => playedLog(w, 2, { role: 'SP', pitch: start(9, 6) })],
    ['믿고 내보낼', w => playedLog(w, 2, { role: 'SP', pitch: start(21, 1) })],
    ['볼넷', w => playedLog(w, 7, { role: 'SP', pitch: start(15, 3, 5) })],
    ['홈런', w => playedLog(w, 7, { role: 'SP', pitch: start(15, 3, 0, 2) })],
  ], pitcherInput)
})

test('코치: 적응, 훈련 효과, 성장, 약점과 강점, 나이', () => {
  says('coach', [
    ['적응', w => { myStatus(w).adaptDays = 12 }],
    ['훈련의 효과', w => { w.me.boosts = [{ rating: 'all', mult: 1.2, until: absDay(w) + 3 }] }],
    ['올랐', w => { rate(w, 50); myPlayer(w).bat.power = 60 }],
    ['많이 처집니다', w => rate(w, 55, { power: 30 })],
    ['무기', w => rate(w, 60, { power: 75 })],
    ['어립니다', w => rate(w, 50)],
    ['나이를 생각', w => { rate(w, 50); myPlayer(w).age = 34 }],
    ['다음 과제', w => { rate(w, 50); myPlayer(w).age = 27 }],
  ])
})

test('메디컬: 부상 정도와 재활 단계, 명단, 피로, 나이', () => {
  says('medical', [
    ['큰 부상', w => { myStatus(w).injury = injured('major', 40) }],
    ['가벼운 부상', w => { myStatus(w).injury = injured('minor', 5) }],
    ['절반', w => { myStatus(w).injury = injured('moderate', 15); w.me.health = { injury: { total: 40 } } }],
    ['앞당기', w => { myStatus(w).injury = injured('moderate', 15); w.me.health = { injury: { total: 40, rushed: true } } }],
    ['명단 기간', w => { myStatus(w).il = { sinceDay: 0, minDays: 10, long: false } }],
    ['적당한', w => { myStatus(w).fatigue = 40 }],
    ['회복에 더', w => { myPlayer(w).age = 36 }],
  ])
})

test('프런트: 이적 요청, 협상, 계약, 옵션, 성적 다섯 단계, 인기', () => {
  says('front', [
    ['이적 요청', w => { w.me.tradeRequest = { club: clubKey(w.me.teamId, w.me.level), until: absDay(w) + 5 } }],
    ['협상', w => { w.me.talks = [{ state: 'open' } as never] }],
    ['마지막 해', w => { myStatus(w).contract = { salaryK: 1000, yearsLeft: 1 } }],
    ['옵션이 얼마', w => { w.forty[w.me.teamId].push(w.me.playerId); myStatus(w).optionsUsed = 2 }],
    ['관심', w => { w.me.popularity = 80 }],
    ['위 레벨', w => hitting(w, 40, 20)],
    ['기대 이상', w => hitting(w, 100, 40)],
    ['조금 못', w => hitting(w, 100, 32)],
    ['장담하기', w => hitting(w, 100, 10)],
  ])
})

/** 올 시즌 지금 레벨의 타격 기록(100타석 이상으로 맞춘다) */
function hitting(w: World, ab: number, h: number) {
  const n = Math.max(1, Math.round(200 / ab))
  w.me.splits = undefined
  w.stats[w.me.playerId] = { g: 50, gs: 50, field: 0, pitch: {} as never, bat: bat(ab * n, h * n) }
}

test('비시즌의 감독은 지난 시즌 기용 빈도로 말하지 않는다', () => {
  const w = newWorld(1, pitcherInput)
  playedLog(w, 10, { started: false, played: false })
  expect(opinionOf(w, 'manager')).toContain('등판 기회')
  w.phase = 'offseason' // 연도는 개막 때 넘어가서 지난 시즌 기록이 남아 있다
  expect(opinionOf(w, 'manager')).not.toContain('등판 기회')
  expect(opinionOf(w, 'manager')).toContain('개막')
})

import { opposedBy, type Opinion } from '../../src/career/opinions'
const op = (role: Opinion['role'], stance: number): Opinion => ({ role, stake: '○', stance, text: '', shift: 0 })
test('의견이 갈린 요청에서만 반대한 사람(결정자·분석팀 제외)의 신뢰가 전이된다', () => {
  expect(opposedBy([op('coach', -1), op('analyst', 1)], 'manager')).toEqual(['coach'])
  expect(opposedBy([op('coach', -1), op('front', -0.5)], 'manager')).toEqual([])           // 다 반대면 갈리지 않았다
  expect(opposedBy([op('coach', -1), op('analyst', 1)], 'coach')).toEqual([])              // 결정자는 기존 패널티가 있다
  expect(opposedBy([op('analyst', -1), op('coach', 1)], 'manager')).toEqual([])            // 분석팀은 신뢰가 없다
  expect(opposedBy([op('coach', -0.3), op('front', 1)], 'manager')).toEqual([])            // 약한 반대는 제외
})

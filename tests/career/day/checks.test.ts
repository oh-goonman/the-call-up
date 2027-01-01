import { ensureOrder, heldSlot, myBatRole, orderToday, patchOrder } from '../../../src/career/batting-order'
import { queueChat, TOPICS } from '../../../src/career/chat'
import { batMove, batTarget } from '../../../src/career/bat-role'
import { headOf, splitChecks, withoutLine } from '../../../src/career/checks'
import { decide, judge, queueMeeting } from '../../../src/career/debut'
import { frontReason } from '../../../src/career/front-reason'
import { LEVEL_MEAN } from '../../../src/career/generate'
import { absDay, persona } from '../../../src/career/form'
import { shownJob } from '../../../src/career/job'
import { addUsage, applyManagerCall, buildSide, restoreSide, snapshotSide } from '../../../src/career/lineup'
import { managerOf } from '../../../src/career/staff'
import { batTalk } from '../../../src/career/talks'
import { PEN } from '../../../src/career/rules'
import { clubKey, emptyStat, type GameEntry } from '../../../src/career/world'
import { newWorld, pitcherInput } from '../../support/career'

test('근거 표식은 결정 방향이 아니라 나에게 유리한지를 따른다', () => {
  const out = frontReason([{ key: 'season', text: '타율이 낮습니다.', side: 'down' }, { key: 'spot', text: '자리가 있습니다.', side: 'up' }], 'demote')
  expect(out).toBe('✕ 타율이 낮습니다\n✓ 자리가 있습니다')
  expect(headOf(`마이너로 내려갑니다.\n${out}`)).toBe('마이너로 내려갑니다.')
})

test('첫 면담: 종합은 높아도 성적을 더한 평가가 낮으면 둘 다 알린다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId], mean = LEVEL_MEAN[w.me.level]
  const rival = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id])
    .find(x => x.id !== me.id && x.position === me.position)!
  w.clubs[clubKey(w.me.teamId, w.me.level)] = [me.id, rival.id]
  w.status[rival.id].il = null
  const rate = (x: typeof me, v: number) => { for (const k of Object.keys(x.bat) as (keyof typeof x.bat)[]) x.bat[k] = v }
  me.age = 33
  w.me.entry = { ...w.me.entry, kind: 'overseas' } as typeof w.me.entry
  rate(me, mean - 2)
  rate(rival, mean - 4)
  delete w.history?.[rival.id]
  const stat = emptyStat()
  Object.assign(stat.bat, { pa: 300, ab: 260, h: 110, d: 22, hr: 18, bb: 38, k: 40 })
  w.stats[rival.id] = stat
  expect(decide(w, 'debut')[1].split('\n').map(line => line[0])).toEqual(['✕', '✕', '✓'])
})

test('성적으로 승격한 어린 선수는 나이가 아니라 성적이 근거다', () => {
  const w = newWorld(1), me = w.players[w.me.playerId]
  me.age = 21
  for (const k of Object.keys(me.bat) as (keyof typeof me.bat)[]) me.bat[k] = 20
  delete w.history?.[me.id]
  ;(w.prev ??= {})[me.id] = 3
  expect(judge(w, 'promoted').plan).toBe('play')
  expect(decide(w, 'promoted')[1]).toContain('✓ 성적이 뛰어남')
})

test('불펜을 지망한 투수의 첫 면담은 불펜 투수진과 견준다', () => {
  const w = newWorld(2, pitcherInput)
  delete w.me.goal
  w.me.aim = 'reliever'
  expect(decide(w, 'debut')[1]).toContain('불펜 경쟁자 평균')
})

test('보직 변경의 방향은 감독 성향의 보직 무게를 따른다', () => {
  expect(batMove('table', 'core', 'classic')).toEqual({ line: 'slot.core', down: false })
  expect(batMove('core', 'table', 'classic')).toEqual({ line: 'slot.back', down: true })
  expect(batMove('table', 'core', 'analytic')).toEqual({ line: 'slot.back', down: true })
  expect(batMove('core', 'lower', 'specialist')).toEqual({ line: 'slot.down', down: true })
})

test('타순 근거는 결정 방향의 사실이 없으면 붙이지 않는다', () => {
  const bad = [{ key: 'form', text: '타율이 낮습니다.', side: 'down' as const }]
  expect(frontReason(bad, 'promote', undefined, true)).toBe('')
  expect(frontReason(bad, 'demote', undefined, true)).toBe('✕ 타율이 낮습니다')
})

test('타자 보직은 바뀔 때 한 번만 알리고, 알리기 전에는 이전 보직을 보인다', () => {
  const { w, id, team, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: w.dayIndex, ids: stored } }
  managerOf(w, team).style = { ...managerOf(w, team).style, order: 'classic' }
  expect(batTalk(w)).toBeNull() // 처음 받는 보직은 화면에만 보인다
  w.order[club].ids = [stored[1], stored[0], ...stored.slice(2)]
  expect(batTalk(w)!.facts).toContain('타자 보직이 테이블세터에서 리드오프로 바뀌었습니다.')
  expect(batTalk(w)).toBeNull()
  expect(w.me.batTold).toEqual({ club, slot: 1 })
  expect(w.order[club].ids[0]).toBe(id)
})

test('타자 보직은 PEN.days 전에는 그대로고, 부상 중 재편을 넘겨도 남는다', () => {
  const { w, id, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: 0, ids: stored } }
  w.dayIndex = PEN.days - 1
  ensureOrder(w)
  expect(w.order![club].ids).toEqual(stored)
  w.status[id].injury = { name: '염좌', daysLeft: 20 } as never
  w.dayIndex = PEN.days
  ensureOrder(w)
  expect(w.order![club].ids).not.toContain(id)
  expect(heldSlot(w.order![club], id)).toBe(1)
})

test('클럽을 떠난 선수의 칸만 새 선수가 채운다', () => {
  const { w, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: 0, ids: stored } }
  w.clubs[club] = w.clubs[club].filter(x => x !== stored[3])
  patchOrder(w)
  const ids = w.order[club].ids
  expect(ids[3]).not.toBe(stored[3])
  expect(ids.filter((_, i) => i !== 3)).toEqual(stored.filter((_, i) => i !== 3))
})

test('최근 성적이 나쁜 하위 타선 타자는 힘이 좋아도 중심 타선 보직을 새로 받지 않는다', () => {
  const slotAfter = (hits: number) => {
    const w = newWorld(1), id = w.me.playerId, club = clubKey(w.me.teamId, w.me.level)
    managerOf(w, w.me.teamId).style = { ...managerOf(w, w.me.teamId).style, order: 'classic' }
    for (const k of Object.keys(w.players[id].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[id].bat[k] = 95
    w.me.log = Array.from({ length: 30 }, (_, i) => ({ y: w.year, d: i, club, played: true, started: true, slot: 2, role: null, pitch: null,
      bat: { pa: 4, ab: 4, h: hits, d: 0, t: 0, hr: 0, k: 1, bb: 0, hbp: 0, sf: 0, sh: 0, r: 0, rbi: 0, sb: 0, cs: 0 } }) as unknown as GameEntry)
    w.dayIndex = 0
    ensureOrder(w)
    const ids = w.order![club].ids.filter(x => x !== id)
    w.order![club].ids = [...ids.slice(0, 6), id, ...ids.slice(6, 8)]
    w.dayIndex = PEN.days
    ensureOrder(w)
    return w.order![club].ids.indexOf(id) + 1
  }
  expect([3, 4, 5]).toContain(slotAfter(2))
  expect([3, 4, 5]).not.toContain(slotAfter(0))
})

/** 인내심이 낮은 전통형 감독의 메이저 팀에서, 힘이 가장 좋은 내 선수가 지난주 2번이었던 상황 */
function coldTwoHole(hits: number) {
  const w = newWorld(1), id = w.me.playerId
  const team = Object.keys(w.clubs).filter(k => k.endsWith(':MLB')).map(k => k.split(':')[0]).find(t => persona(w, 'manager', t).patience < 0.4)!
  const club = clubKey(team, 'MLB')
  w.clubs[clubKey(w.me.teamId, w.me.level)] = w.clubs[clubKey(w.me.teamId, w.me.level)].filter(x => x !== id)
  w.me.teamId = team; w.me.level = 'MLB'
  w.clubs[club].push(id)
  managerOf(w, team).style = { ...managerOf(w, team).style, order: 'classic' }
  for (const k of Object.keys(w.players[id].bat) as (keyof typeof w.players[string]['bat'])[]) w.players[id].bat[k] = 95
  w.me.log = Array.from({ length: 30 }, (_, i) => ({ y: w.year, d: i, club, played: true, started: true, slot: 2, role: null, pitch: null,
    bat: { pa: 4, ab: 4, h: hits, d: 0, t: 0, hr: 0, k: 1, bb: 0, hbp: 0, sf: 0, sh: 0, r: 0, rbi: 0, sb: 0, cs: 0 } }) as unknown as GameEntry)
  const others = w.clubs[club].filter(x => x !== id && w.players[x].position !== 'P').slice(0, 8)
  return { w, id, team, club, stored: [others[0], id, ...others.slice(1)] }
}

test('연패 재편에서도 최근 성적이 나쁜 2번 타자는 4번으로 가지 않는다', () => {
  const slotAfter = (hits: number) => {
    const { w, id, team, club, stored } = coldTwoHole(hits)
    ;(w.standings[club] ??= { w: 0, l: 5 } as never).last = 'LLLLL'
    return orderToday(w, team, stored.map(x => ({ player: w.players[x] })), { ids: stored }, () => 0).findIndex(s => s.player.id === id) + 1
  }
  expect(slotAfter(2)).toBe(4)
  expect([3, 4, 5]).not.toContain(slotAfter(0))
})

test('LLM 감독의 타순은 보직 안에서만 바꿀 수 있다', () => {
  const { w, team, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: w.dayIndex, ids: stored } }
  const side = buildSide(w, team, 'MLB', w.dayIndex), ids = side.lineup.map(s => s.player.id)
  const call = (order: string[]) => applyManagerCall(w, side, w.dayIndex, { swaps: [], order, starterId: null, plan: null }).lineup.map(s => s.player.id)
  const swap = (i: number, j: number) => ids.map((x, k) => (k === i ? ids[j] : k === j ? ids[i] : x))
  expect(call(swap(2, 3))).toEqual(swap(2, 3))
  expect(call(swap(1, 3))).toEqual(ids)
  expect(call(swap(4, 6))).toEqual(ids)
})

test('타순 내리기 요청은 2번 타자를 하위 타선으로 보내고 화면도 따라간다', () => {
  const { w, id, team, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: w.dayIndex, ids: stored } }
  w.me.role = { teamId: team, level: 'MLB', role: 'core', plan: 'play' } as never
  addUsage(w, { order: { to: batTarget(myBatRole(w), 'down', 'classic')!, until: absDay(w) + 10 } })
  expect(shownJob(w)).toBe('하위 타선')
  expect(buildSide(w, team, 'MLB', w.dayIndex).lineup.findIndex(s => s.player.id === id) + 1).toBeGreaterThanOrEqual(6)
})

test('다친 4번 타자를 대신해 뛰어도 다친 선수나 다른 칸의 보직을 빼앗지 않는다', () => {
  for (const hits of [0, 2]) {
    const { w, id, club, stored } = coldTwoHole(hits)
    const spare = w.clubs[club].find(x => !stored.includes(x) && x !== id && w.players[x].position !== 'P')!
    const ids = [...stored.filter(x => x !== id), spare]
    w.order = { [club]: { year: w.year, day: 0, ids: [...ids] } }
    w.status[ids[3]].il = { kind: 10, daysLeft: 20 } as never
    w.me.log = w.me.log!.map(e => ({ ...e, slot: 4 }))
    patchOrder(w)
    expect(w.order[club].ids).toEqual(ids)
  }
})

test('부상 중 재편을 넘긴 선수는 나으면 원래 칸으로 돌아온다', () => {
  const { w, id, club, stored } = coldTwoHole(2)
  w.order = { [club]: { year: w.year, day: 0, ids: stored } }
  w.status[id].injury = { name: '염좌', daysLeft: 20 } as never
  w.dayIndex = PEN.days
  ensureOrder(w)
  w.status[id].injury = null
  patchOrder(w)
  expect(w.order![club].ids.indexOf(id)).toBe(1)
  expect(new Set(w.order![club].ids).size).toBe(9)
})

test('통보에서 대사를 빼도 체크리스트의 줄바꿈은 남는다', () => {
  expect(withoutLine('AA로 승격했습니다. 수고했네.\n✓ 성적이 좋음\n✕ 나이가 많음', '수고했네.')).toBe('AA로 승격했습니다.\n✓ 성적이 좋음\n✕ 나이가 많음')
})

test('한 줄로 저장된 옛 통보는 화면에서 다시 나눈다', () => {
  expect(splitChecks('승격했습니다. · 타율 .263 ✓ 타율 .306 · 옵션 3회 남음 다음 점검은 14일 뒤입니다.'))
    .toBe('승격했습니다.\n· 타율 .263\n✓ 타율 .306\n· 옵션 3회 남음\n다음 점검은 14일 뒤입니다.')
  expect(splitChecks('타구 · 염좌: 약 3일')).toBe('타구 · 염좌: 약 3일')
})

test('승격 통보와 강등 통보는 답변이 다르다', () => {
  const w = newWorld(1)
  const ids = (facts: string) => TOPICS['front.notice'].options(w, queueChat(w, 'front.notice', facts)).map(o => o.id)
  expect(ids('AA로 승격했습니다.')).toEqual(['ready', 'late'])
  expect(ids('A+로 내려갑니다.')).toEqual(['ready', 'complain'])
})

test('타자는 감독 면담에서 보직을 듣고, 경기 기록이 쌓이기 전에도 칩에 보인다', () => {
  const w = newWorld(1)
  const [chat] = queueMeeting(w, 'season')
  const told = w.me.batTold!
  expect(chat.ctx.job).toBeTruthy()
  expect(told.club).toBe(clubKey(w.me.teamId, w.me.level))
  expect(chat.line).toMatch(told.slot ? '맡기겠습니다' : '벤치에서 출발')
  w.me.chats = []
  expect(shownJob(w)).toBe(chat.ctx.job)
  // 벤치라고 들은 뒤 처음 받는 보직도 통보한다
  w.me.batTold = { club: told.club, slot: 0 }
  ensureOrder(w)
  const ids = w.order![told.club]!.ids, at = ids.indexOf(w.me.playerId)
  if (at >= 0) ids[at] = ids[6] // 이미 타순에 있으면 자리를 맞바꾼다
  ids[6] = w.me.playerId
  const p = batTalk(w)!
  expect(p.facts).toBe('타자 보직을 하위 타선으로 맡게 됐습니다.')
  expect(TOPICS[p.topic].options(w, { ...queueChat(w, p.topic, p.facts, p.ctx) }).map(o => o.id)).toEqual(['accept'])
})

test('보직과 다른 타순에 서면 이유를 적고, 아침 사본에도 남는다', () => {
  const w = newWorld(1), me = w.me.playerId, key = clubKey(w.me.teamId, w.me.level)
  ensureOrder(w)
  const ids = w.order![key]!.ids
  if (!ids.includes(me)) ids[6] = me
  const at = ids.indexOf(me)
  ;[ids[at], ids[6]] = [ids[6], ids[at]] // 내 보직은 하위 타선(7번)
  addUsage(w, { order: { to: 2, until: absDay(w) + 3 } })
  const side = buildSide(w, w.me.teamId, w.me.level, w.dayIndex)
  const spot = side.lineup.find(s => s.player.id === me)!
  expect(spot.why).toBe('보직은 하위 타선이지만 오늘은 다른 타순입니다.\n✓ 요청한 타순을 반영')
  expect(restoreSide(w, snapshotSide(side))!.lineup.find(s => s.player.id === me)!.why).toBe(spot.why)
})

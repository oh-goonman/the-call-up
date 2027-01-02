import { changeStyle, fastForward, perfBonus, rebalanceOrg, requestRetire, respondPosition, stepDay, stopEvent, STOP_KINDS, dayBrief, type CareerEvent, summarize } from '../../../src/career/career'
import { ruleDecisions, type Decisions } from '../../../src/career/decisions'
import { clubKey, emptyStat, myPlayer } from '../../../src/career/world'
import { pitcherValue } from '../../../src/career/overall'
import { newWorld, pitcherInput, playedLog, nextWeek, strongMe, clubPitchers, clubSize, REST } from '../../support/career'
import { vi } from 'vitest'
import { seedPostseason } from '../../../src/career/postseason'

const force = vi.hoisted(() => ({ injury: false }))
vi.mock('../../../src/career/status', async orig => {
  const actual = await orig<typeof import('../../../src/career/status')>()
  return { ...actual, rollInjury: (rng: Parameters<typeof actual.rollInjury>[0], o: Parameters<typeof actual.rollInjury>[1]) =>
    force.injury ? { name: '테스트 부상', severity: 'minor' as const, minDays: 2, maxDays: 10 } : actual.rollInjury(rng, o) }
})

const fake = (over: Partial<Decisions> = {}): Decisions => ({ ...ruleDecisions, ...over })
const ev = (kind: CareerEvent['kind']): CareerEvent => ({ kind, text: kind })

test('stepDay: 하루가 지나고 내 경기 기록이 report에 있다', async () => {
  const w = newWorld(1)
  const { report, events } = await stepDay(w, REST, ruleDecisions)
  expect(w.dayIndex).toBe(1); expect(report!.dayIndex).toBe(0); expect(report!.myGame).not.toBeNull()
  expect(Array.isArray(events)).toBe(true)
})
test('(RF5) 불가능한 행동은 Error이고 월드가 그대로다', async () => {
  const w = newWorld(1, pitcherInput)
  const before = JSON.stringify(w)
  await expect(stepDay(w, { kind: 'batting' }, ruleDecisions)).rejects.toThrow('투수')
  expect(JSON.stringify(w)).toBe(before)
})
test('부상: 가짜 medical이 범위 밖 일수를 주면 [min,max]로 잘린다', async () => {
  for (const [ask, want] of [[999, 10], [0, 2], [5, 5]] as const) {
    const w = newWorld(1)
    myPlayer(w).bat = { contact: 99, power: 99, eye: 99, speed: 99, fielding: 99, arm: 99 }
    force.injury = true
    let got: CareerEvent | undefined
    for (let i = 0; i < 6 && !got; i++) got = (await stepDay(w, REST, fake({ medical: async () => ({ recoveryDays: ask, line: '진단' }) }))).events.find(e => e.kind === 'injury')
    force.injury = false
    expect(got).toBeDefined()
    expect(got!.from).toBe('medical')
    expect(w.status[w.me.playerId].injury!.daysLeft).toBe(want)
  }
})
test('stopEvent: STOP_KINDS만 골라 첫 이벤트를 돌려준다(순수 함수)', () => {
  expect(stopEvent([])).toBeNull()
  expect(stopEvent([ev('news'), ev('recovered')])).toBeNull()
  expect(stopEvent([ev('news'), ev('promotion'), ev('injury')])!.kind).toBe('promotion')
  for (const k of STOP_KINDS) expect(stopEvent([ev(k)])!.kind).toBe(k)
})
test('(RF3) fastForward 모드가 모두 400일 안에 끝나고 days가 정확하다', async () => {
  const w = newWorld(1)
  const run = async (mode: Parameters<typeof fastForward>[1]) => {
    const d0 = w.dayIndex, r = await fastForward(w, mode, ruleDecisions)
    expect(r.days).toBeLessThanOrEqual(400); expect(w.dayIndex - d0).toBe(r.days)
    return r
  }
  const g = await run('nextGame'); expect(g.days).toBeGreaterThanOrEqual(1)
  const wk = await run('week'); expect(wk.days).toBeLessThanOrEqual(7); if (wk.stoppedFor === 'done') expect(wk.days).toBe(7)
  const ne = await run('nextEvent'); expect(ne.days).toBeGreaterThan(0)
  const se = await run('seasonEnd')
  expect(se.stoppedFor === 'done' || STOP_KINDS.includes(se.stoppedFor as CareerEvent['kind'])).toBe(true)
  expect(await fastForward(w, 'nextGame', ruleDecisions)).toBeDefined()
}, 120_000)
test('(RF3) 한 시즌 전체: 정규시즌 → 포스트시즌 → 비시즌 20주 → 다음 시즌', async () => {
  const w = newWorld(1)
  const startYear = w.year
  let guard = 0
  while (w.phase !== 'offseason' && guard++ < 60) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('offseason'); expect(w.me.seasons).toHaveLength(1); expect(w.lastAwards).toHaveLength(2)
  expect(w.me.seasons.at(-1)!.ratings).toBeDefined()
  expect(w.postseason!.round).toBe('done'); expect(w.postseason!.champion).not.toBeNull()
  expect(Object.values(w.status).some(s => s.mlbSeasons > 0)).toBe(true)
  const lastWins = w.standings[clubKey('LAD', 'MLB')].w
  expect(lastWins).toBeGreaterThan(0)
  for (let i = 0; i < 20; i++) await nextWeek(w, ruleDecisions)
  expect(w.phase).toBe('season'); expect(w.year).toBe(startYear + 1); expect(w.dayIndex).toBe(0); expect(w.offseasonWeek).toBe(0)
  expect(w.standings[clubKey('LAD', 'MLB')]).toEqual({ w: 0, l: 0, rs: 0, ra: 0 }); expect(w.stats).toEqual({}); expect(w.makeups).toEqual({})
  expect(w.postseason).toBeNull(); expect(w.allStars).toBeNull()
  // 메이저에 부상자가 있으면 트리플A 등에서 올라와 채우므로, 정원은 뛸 수 있는 선수와 조직 총원으로 확인한다
  for (const [k, ids] of Object.entries(w.clubs)) {
    const [team, level] = k.split(':') as [string, 'MLB']
    const il = w.clubs[clubKey(team, 'MLB')].filter(id => w.status[id].il !== null).length
    const active = ids.filter(id => level !== 'MLB' || w.status[id].il === null)
    expect(active.length, k).toBeLessThanOrEqual(clubSize(level)); expect(active.length, k).toBeGreaterThanOrEqual(clubSize(level) - il)
    if (level === 'MLB') expect(active.length, k).toBe(clubSize(level))
    const pit = active.filter(id => w.players[id].position === 'P').length
    expect(pit, k).toBeLessThanOrEqual(clubPitchers(level)); expect(pit, k).toBeGreaterThanOrEqual(clubPitchers(level) - il)
  }
  const all = [...Object.values(w.clubs).flat(), ...w.freeAgents]
  expect(new Set(all).size).toBe(all.length); expect(all.sort()).toEqual(Object.keys(w.players).sort())
  for (const p of Object.values(w.players)) for (const v of [...Object.values(p.bat), ...Object.values(p.pitch ?? {})]) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(99) }
  expect(w.players[w.me.playerId]).toBeDefined(); expect(myPlayer(w).age).toBe(20)
  expect(w.clubs[clubKey(w.me.teamId, w.me.level)]).toContain(w.me.playerId)
  for (const s of Object.values(w.status)) { expect(s.fatigue).toBe(0); expect(s.availableFromDay).toBe(-99) }
  await stepDay(w, REST, ruleDecisions) // 다음 시즌도 바로 진행된다
  expect(w.dayIndex).toBe(1)
}, 240_000)
test('(RF3) 내 선수가 강제 은퇴하면 이후 진행 함수가 바로 반환한다', async () => {
  const w = newWorld(1)
  w.phase = 'offseason'; w.offseasonWeek = 1; myPlayer(w).age = 44
  const events = await nextWeek(w, ruleDecisions)
  expect(w.me.retired).toBe(true); expect(events.some(e => e.kind === 'retired')).toBe(true)
  const week = w.offseasonWeek
  expect(await nextWeek(w, ruleDecisions)).toEqual([]); expect(w.offseasonWeek).toBe(week)
  expect(await stepDay(w, REST, ruleDecisions)).toEqual({ report: null, events: [] })
  expect(await fastForward(w, 'seasonEnd', ruleDecisions)).toEqual({ days: 0, stoppedFor: 'retired', events: [] })
})
test('requestRetire는 미국 생활을 끝내고 소식을 남긴다', () => {
  const w = newWorld(1); requestRetire(w)
  expect(w.me.retired).toBe(true); expect(w.news.at(-1)!.text).toContain('마치겠다')
})
test('rebalanceOrg: 모든 클럽 26명, 투수 13명, 중복·누락 없음, 내 선수는 자기 클럽', () => {
  const w = newWorld(1)
  const team = w.me.teamId
  const keys = ['MLB', 'AAA', 'AA', 'A+', 'A', 'ROK'].map(l => clubKey(team, l as 'MLB'))
  const before = keys.flatMap(k => w.clubs[k]).sort()
  // 클럽 사이로 선수를 섞는다
  const [a, b] = [w.clubs[keys[0]], w.clubs[keys[5]]]
  const i = a.findIndex(id => w.players[id].position === 'P'), j = b.findIndex(id => w.players[id].position === 'P')
  ;[a[i], b[j]] = [b[j], a[i]]
  rebalanceOrg(w, team)
  expect(keys.map(k => w.clubs[k].length)).toEqual([26, 28, 28, 30, 30, 35])
  expect(keys.map(k => w.clubs[k].filter(id => w.players[id].position === 'P').length)).toEqual([13, 14, 14, 15, 15, 18])
  expect(keys.flatMap(k => w.clubs[k]).sort()).toEqual(before)
  expect(w.clubs[clubKey(team, w.me.level)]).toContain(w.me.playerId)
  const mlbP = w.clubs[keys[0]].filter(id => w.players[id].position === 'P').map(id => pitcherValue(w.players[id]))
  const romP = w.clubs[keys[5]].filter(id => w.players[id].position === 'P' && id !== w.me.playerId).map(id => pitcherValue(w.players[id]))
  expect(Math.min(...mlbP)).toBeGreaterThanOrEqual(Math.max(...romP))
})
test('changeStyle: 비시즌 전반에만, 축마다 한 번, 투수·타자 스타일 검증', () => {
  const w = newWorld(1)
  expect(changeStyle(w, 's1', 'power').ok).toBe(false) // 시즌 중
  w.phase = 'offseason'
  const cur = myPlayer(w).batStyles.s1, other = cur === 'power' ? 'gap' : 'power'
  expect(changeStyle(w, 's1', 'nonsense').ok).toBe(false)
  expect(changeStyle(w, 's1', 'funky').ok).toBe(false) // 투수 스타일은 타자에게 불가
  expect(changeStyle(w, 's1', cur).ok).toBe(false)
  expect(changeStyle(w, 's1', other)).toEqual({ ok: true }); expect(myPlayer(w).batStyles.s1).toBe(other)
  const d = myPlayer(w).dist; expect(d.GB + d.LD + d.FB + d.PU).toBeCloseTo(1, 6)
  expect(changeStyle(w, 's1', cur).ok).toBe(false)           // 같은 축은 한 번
  expect(changeStyle(w, 's2', myPlayer(w).batStyles.s2 === 'grind' ? 'speed' : 'grind').ok).toBe(true)
  w.offseasonWeek = 14
  expect(changeStyle(w, 's3', myPlayer(w).batStyles.s3 === 'calm' ? 'oppo' : 'calm').ok).toBe(false)
  const p = newWorld(1, pitcherInput); p.phase = 'offseason'
  expect(changeStyle(p, 's1', 'gap').ok).toBe(false); expect(changeStyle(p, 's1', myPlayer(p).pitchStyles!.s1 === 'funky' ? 'command' : 'funky').ok).toBe(true)
})
test('승격: 가짜 front가 promote를 주면 레벨이 한 단계 오르고 클럽 인원이 유지된다', async () => {
  const w = strongMe(newWorld(2)); playedLog(w, 90)
  const d = fake({ front: async () => ({ move: 'promote', line: '승격!' }) })
  // 투수는 같은 날 부상 빈자리를 아래에서 맞바꾸지 않고 채울 수 있어, 승격이 인원을 지키는지는 야수로 본다
  const bats = (l: 'A' | 'A+') => w.clubs[clubKey(w.me.teamId, l)].filter(id => w.players[id].position !== 'P').length
  const before = [bats('A'), bats('A+')]
  const events: CareerEvent[] = []
  for (let i = 0; i < 14; i++) events.push(...(await stepDay(w, REST, d)).events)
  expect(events.some(e => e.kind === 'promotion')).toBe(true)
  expect(w.me.level).toBe('A+')
  expect([bats('A'), bats('A+')]).toEqual(before)
  expect(w.clubs[clubKey(w.me.teamId, 'A+')]).toContain(w.me.playerId); expect(w.clubs[clubKey(w.me.teamId, 'A')]).not.toContain(w.me.playerId)
})
test('포지션 제안: 가짜 positionAdvice가 pick을 주면 pendingOffer가 생기고 수락·거절이 처리된다', async () => {
  const w = newWorld(1)
  w.players[w.me.playerId].bat.arm = 20
  const pick = { kind: 'change', position: '2B', reason: 'misfit' } as const
  const events: CareerEvent[] = []
  for (let i = 0; i < 14; i++) events.push(...(await stepDay(w, REST, fake({ positionAdvice: async () => ({ pick, line: '2루 어때?' }) }))).events)
  expect(events.some(e => e.kind === 'positionOffer')).toBe(true); expect(w.me.pendingOffer).toEqual(pick)
  respondPosition(w, false); expect(w.me.pendingOffer).toBeNull()
  w.me.pendingOffer = pick; respondPosition(w, true); expect(myPlayer(w).position).toBe('2B')
})
test('같은 선택이면 같은 결과(결정성)', async () => {
  const a = newWorld(1), b = newWorld(1)
  for (let i = 0; i < 20; i++) { await stepDay(a, REST, ruleDecisions); await stepDay(b, REST, ruleDecisions) }
  expect(JSON.stringify(a)).toBe(JSON.stringify(b))
})
test('perfBonus: 표본이 작으면 0, 좋은 타자는 +, 나쁜 투수는 −', () => {
  const w = newWorld(1, pitcherInput)
  expect(perfBonus(w, w.me.playerId)).toBe(0)
  w.stats[w.me.playerId] = { ...emptyStat(), pitch: { ...emptyStat().pitch, outs: 90, r: 30, h: 45, bb: 22, k: 8, hr: 9 } }
  expect(perfBonus(w, w.me.playerId)).toBe(-4)
  const h = newWorld(1)
  h.stats[h.me.playerId] = { ...emptyStat(), bat: { ...emptyStat().bat, pa: 100, ab: 90, h: 40, d: 10, hr: 8, bb: 10 } }
  expect(perfBonus(h, h.me.playerId)).toBeGreaterThan(0)
})
test('dayBrief: 오늘 경기와 가능한 행동', () => {
  const w = newWorld(1)
  const b = dayBrief(w)
  expect(b).toMatchObject({ dayIndex: 0, month: 3, dom: 27, phase: 'season', level: 'A' })
  expect(b.game).not.toBeNull(); expect(b.actions).toContain('batting'); expect(b.actions).not.toContain('pitching')
  expect(dayBrief(newWorld(1, pitcherInput)).actions).toContain('pitching')
})

test('(최종 리뷰) 포스트시즌에서 시즌 끝까지는 비시즌까지 진행한다', async () => {
  const w = newWorld(1)
  w.dayIndex = w.schedule.length; w.phase = 'postseason'; w.postseason = seedPostseason(w)
  let guard = 0
  while (w.phase === 'postseason' && guard++ < 10) await fastForward(w, 'seasonEnd', ruleDecisions)
  expect(w.phase).toBe('offseason')
  expect(guard).toBeLessThanOrEqual(3) // 이벤트(탈락·수상 등)로 멈춰도 몇 번 안에 끝난다
})

test('투수 요약의 이닝은 야구식 표기', () => {
  expect(summarize({ myGame: { bat: null, pitch: { outs: 17, r: 2 } } } as never)).toBe('5 2/3이닝 2실점')
})

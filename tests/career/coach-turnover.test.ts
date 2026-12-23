import { COACH_TURNOVER, replaceCoach, reviewCoaches, turnoverChance } from '../../src/career/coach-turnover'
import { ruleDecisions as D } from '../../src/career/decisions'
import { coachOf, frontOf } from '../../src/career/staff'
import { npcOf } from '../../src/npc/state'
import { TEAMS } from '../../src/data/teams'
import { newWorld, nextWeek } from './fixtures'

test('코치를 바꾸면 옛 코치는 풀로 가고 새 코치는 신뢰 50, 기억 없이 시작한다', () => {
  const w = newWorld(1), t = w.me.teamId, old = coachOf(w, t), oldName = npcOf(w, 'coach').name
  npcOf(w, 'coach').trust = 80; npcOf(w, 'coach').memory.push('옛 기억')
  const r = replaceCoach(w, t)
  expect(r.fired).toBe(oldName); expect(r.hired).not.toBe(oldName)
  expect(w.coachPool!.some(c => c.name === oldName && c.from === t)).toBe(true)
  expect(coachOf(w, t).n).toBe(old.n + 1); expect(npcOf(w, 'coach')).toEqual({ name: r.hired, trust: 50, memory: [] })
  for (let i = 0; i < 40; i++) replaceCoach(w, TEAMS[i % 30].id)
  expect(w.coachPool!.length).toBeLessThanOrEqual(COACH_TURNOVER.poolMax)
})
test('교체 확률: 감독이 바뀌었거나 부진이 이어졌으면 오르고, 전통형 프런트는 낮다', () => {
  const w = newWorld(1), t = w.me.teamId, fr = frontOf(w, t)
  fr.style = 'data'; fr.lows = 0; const base = turnoverChance(w, t)
  w.coachDue = [t]; const due = turnoverChance(w, t); w.coachDue = []
  fr.lows = 2; const slump = turnoverChance(w, t)
  expect(due).toBeGreaterThan(base * 5); expect(slump).toBeGreaterThan(base * 4)
  fr.lows = 0; fr.style = 'traditional'; expect(turnoverChance(w, t)).toBeLessThan(base)
})
test('아무 일 없는 시즌에는 연 1건 남짓 바뀌고, 감독 교체 표시는 지워진다', () => {
  let total = 0
  for (let seed = 1; seed <= 60; seed++) {
    const w = newWorld(seed); for (const t of TEAMS) { frontOf(w, t.id).lows = 0 }
    total += reviewCoaches(w).length
  }
  expect(total / 60).toBeGreaterThan(0.6); expect(total / 60).toBeLessThan(2.0)   // 기대 30 x 4% = 1.2
  const w = newWorld(1); w.coachDue = ['NYY']; reviewCoaches(w); expect(w.coachDue).toEqual([])
})
test('조직 재편 주에 내 구단 코치가 바뀌면 알리고 코치의 구종 제안을 거둔다', async () => {
  for (let seed = 1; seed <= 12; seed++) {
    const w = newWorld(seed), before = npcOf(w, 'coach').name
    frontOf(w, w.me.teamId).lows = 5; w.coachDue = [w.me.teamId]
    w.me.pendingPitch = { kind: 'learn', pitch: 'slider', why: 'x' } as never
    w.phase = 'offseason'; w.offseasonWeek = 2   // 조직 재편 주
    await nextWeek(w, D)
    if (npcOf(w, 'coach').name === before) continue
    expect(w.news.some(n => n.text === `코치가 바뀌었습니다: ${before} → ${npcOf(w, 'coach').name}`)).toBe(true)
    expect(w.me.pendingPitch).toBeNull(); return
  }
  throw new Error('12개 시드에서 교체가 없었습니다')
}, 120000)

import { describe, expect, it } from 'vitest'
import { endOfDay, playDay } from '../../src/career/day'
import { moveMe } from '../../src/career/offseason'
import { withRehab } from '../../src/career/rehab'
import { processIL } from '../../src/career/roster'
import { clubKey, type World } from '../../src/career/world'
import type { Level } from '../../src/data/teams'
import { newWorld } from './fixtures'

/** 그 레벨의 (내가 아닌) 야수가 긴 부상의 마지막 날을 맞는다. */
function healing(level: Level): { w: World; id: string; team: string } {
  const w = newWorld(), team = w.me.teamId
  const id = w.clubs[clubKey(team, level)].find(x => x !== w.me.playerId && w.players[x].position !== 'P')!
  w.dayIndex = 100
  w.status[id].injury = { name: '햄스트링', daysLeft: 1, spec: { name: '햄스트링', severity: 'moderate', minDays: 15, maxDays: 30 }, long: true }
  return { w, id, team }
}

describe('재활 경기', () => {
  it('메이저 선수는 AAA에서 뛰고, 기록은 시즌에 넣지 않고, 기간이 끝나면 복귀한다', () => {
    const { w, id, team } = healing('MLB')
    w.status[id].il = { sinceDay: 80, minDays: 10, long: false }
    endOfDay(w, new Set(), [id])
    expect(w.status[id].rehab).toBe(7)
    expect(processIL(w).activated).not.toContain(id)
    withRehab(w, () => {
      expect(w.clubs[clubKey(team, 'AAA')]).toContain(id)
      expect(w.status[id].il).toBeNull()
    })
    expect(w.clubs[clubKey(team, 'MLB')]).toContain(id)
    expect(w.status[id].il).not.toBeNull()
    let guard = 0
    while (w.status[id].rehab && guard++ < 20) {
      playDay(w)
      w.status[id].injury = null // 재활 중 재부상은 여기서 보지 않는다
    }
    expect(w.stats[id]?.g ?? 0).toBe(0)
    expect(processIL(w).activated).toContain(id)
  })
  it('마이너 선수는 한 단계 아래에서, 루키는 바로 복귀한다', () => {
    const aaa = healing('AAA')
    endOfDay(aaa.w, new Set(), [aaa.id])
    withRehab(aaa.w, () => expect(aaa.w.clubs[clubKey(aaa.team, 'AA')]).toContain(aaa.id))
    const rok = healing('ROK')
    endOfDay(rok.w, new Set(), [rok.id])
    expect(rok.w.status[rok.id].rehab).toBeUndefined()
  })
  it('내 선수는 재활 경기를 치르고 원래 레벨로 남는다', () => {
    const w = newWorld(), me = w.me.playerId
    moveMe(w, 'AAA', true)
    w.dayIndex = 100
    w.status[me].injury = { name: '햄스트링', daysLeft: 1, spec: { name: '햄스트링', severity: 'moderate', minDays: 15, maxDays: 30 }, long: true }
    endOfDay(w, new Set(), [me])
    let game = null
    for (let i = 0; i < 6 && !game?.played; i++) { game = playDay(w).myGame; w.status[me].injury = null }
    expect(game).toMatchObject({ rehab: true, level: 'AA', played: true })
    expect(w.me.level).toBe('AAA')
    expect(w.me.rehabStat!.g).toBeGreaterThan(0)
    expect(w.stats[me]?.g ?? 0).toBe(0)
  })
})

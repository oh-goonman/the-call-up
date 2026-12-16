import { describe, expect, it } from 'vitest'
import { replaceable } from '../../src/career/freeagents'
import { runGmCheck } from '../../src/career/gm-ai'
import { overall } from '../../src/career/overall'
import { levelOf, merit } from '../../src/career/perf'
import { bestMinor } from '../../src/career/roster'
import { clubKey, emptyStat, type StatLine, type World } from '../../src/career/world'
import type { Level } from '../../src/data/teams'
import { newWorld } from './fixtures'

const line = (bat: Partial<StatLine['bat']>): StatLine => { const s = emptyStat(); s.g = 60; Object.assign(s.bat, bat); return s }
const good = () => line({ pa: 250, ab: 220, h: 80, d: 15, hr: 14, bb: 28, k: 35 })
const bad = () => line({ pa: 250, ab: 235, h: 35, d: 4, bb: 12, k: 90 })
const setAll = (w: World, id: string, v: number) => { const b = w.players[id].bat as unknown as Record<string, number>; for (const k of Object.keys(b)) b[k] = v }
/** NYY의 그 레벨 야수들. 모두 같은 능력치 50, 첫 선수와 같은 포지션을 앞에 모은다 */
const hitters = (w: World, level: Level) => {
  const ids = w.clubs[clubKey('NYY', level)].filter(id => w.players[id].position !== 'P' && id !== w.me.playerId)
  for (const id of ids) setAll(w, id, 50)
  return ids
}

describe('merit', () => {
  it('능력치가 같으면 성적이 순위를 가르고, 기록이 없으면 능력치 그대로', () => {
    const w = newWorld(1), [a, b, c] = hitters(w, 'MLB')
    w.stats[a] = good(); w.stats[b] = bad()
    expect(merit(w, a)).toBeGreaterThan(overall(w.players[a]))
    expect(merit(w, b)).toBeLessThan(overall(w.players[b]))
    expect(merit(w, c)).toBe(overall(w.players[c]))
  })
  it('위 레벨 자리를 견줄 때는 아래 레벨의 호성적을 깎는다', () => {
    const w = newWorld(1), [a] = hitters(w, 'AA')
    w.stats[a] = good()
    expect(merit(w, a, 'MLB')).toBeLessThan(merit(w, a))
    expect(merit(w, a, 'MLB')).toBeGreaterThan(overall(w.players[a]))
  })
  it('선수가 옮겨 가도 지금 레벨을 안다', () => {
    const w = newWorld(1), [a] = hitters(w, 'AA'), from = w.clubs[clubKey('NYY', 'AA')]
    expect(levelOf(w, a)).toBe('AA')
    from.splice(from.indexOf(a), 1); w.clubs[clubKey('NYY', 'AAA')].push(a)
    expect(levelOf(w, a)).toBe('AAA')
  })
})

describe('성적이 구단의 판단을 바꾼다', () => {
  it('내보낼 선수와 올릴 선수', () => {
    const w = newWorld(1), mlb = hitters(w, 'MLB'), aaa = hitters(w, 'AAA')
    const out = mlb[3]; w.stats[out] = bad()
    expect(replaceable(w, 'NYY', w.players[out].position, 'MLB')).toBe(out)
    const up = aaa[2]; w.stats[up] = good()
    expect(bestMinor(w, 'NYY', false, w.players[up].position, true)!.id).toBe(up)
  })
  it('2주 점검: 능력치가 같아도 부진한 선수는 잘 치는 AAA 선수와 바뀐다', () => {
    const w = newWorld(1), mlb = hitters(w, 'MLB'), aaa = hitters(w, 'AAA')
    const out = mlb.find(m => aaa.some(c => w.players[c].position === w.players[m].position))!
    const up = aaa.find(c => w.players[c].position === w.players[out].position)!
    w.status[out].optionsUsed = 0; w.status[out].mlbDays = 0; delete w.status[out].rule5
    w.stats[out] = bad(); w.stats[up] = good()
    const r = runGmCheck(w)
    expect(r.demoted).toContain(out)
    expect(r.promoted).toContain(up)
  })
})

import { describe, expect, test } from 'vitest'
import { runEdit } from '../../src/career/admin'
import { createPreset, readEdit, type PresetKind } from '../../src/career/admin-player'
import { stepDay } from '../../src/career/career'
import { ruleDecisions as D } from '../../src/career/decisions'
import { toJson } from '../../src/save'
import { REST } from '../support/career'

describe.each<PresetKind>(['hitter', 'pitcher'])('시험 선수: %s', kind => {
  test('언제 만들어도 같고, 그대로 적용하면 값이 바뀌지 않는다', async () => {
    const w = createPreset(kind)
    expect(toJson(createPreset(kind))).toBe(toJson(w))
    const was = readEdit(w), dist = structuredClone(w.players[w.me.playerId].dist)
    await runEdit(w, D, structuredClone(was))
    expect(readEdit(w)).toEqual(was)
    expect(w.players[w.me.playerId].dist).toEqual(dist)
  }, 60000)

  test('바꾼 값이 들어가고 하루가 넘어간다', async () => {
    const w = createPreset(kind), e = readEdit(w)
    const key = Object.keys(e.ratings)[0]
    e.ratings[key] = 80
    e.styles.s1 = kind === 'pitcher' ? 'command' : 'power'
    e.styles.s4 = 'streaky'
    if (e.pitches) { e.pitches.slider = 90; e.pitches.curve = 0 } else e.positions!['2B'] = 95
    Object.assign(e, { age: 30, service: 6, salaryK: 5000, years: 3, popularity: 90, trust: { manager: 80, coach: 70, front: 60 } })
    const r = await runEdit(w, D, e)
    expect(r.problems).toEqual([])
    expect(readEdit(w)).toEqual({ ...e, pitches: e.pitches && { ...e.pitches } })
    await stepDay(w, REST, D, { fast: true })
  }, 60000)

  test('범위를 벗어난 값은 거절한다', async () => {
    const w = createPreset(kind), e = readEdit(w)
    e.age = Number.NaN
    await expect(runEdit(w, D, e)).rejects.toThrow('나이')
  }, 60000)
})

import { expect, it } from 'vitest'
import { buildSide } from '../../../src/career/lineup'
import { applyFront, moveMe } from '../../../src/career/offseason'
import { easeSlump, updateForm } from '../../../src/career/streak'
import { clubKey, emptyBat, emptyStat } from '../../../src/career/world'
import { newWorld, playedLog } from '../../support/career'

it('감은 한 경기에 크게 내려가지 않고, 깊은 부진은 벗어나는 선을 넘어야 풀린다', () => {
  const w = newWorld(1), id = w.me.playerId, st = w.status[id]
  const season = { ...emptyBat(), pa: 400, ab: 360, h: 140, hr: 30, bb: 40 }
  w.stats[id] = { ...emptyStat(), g: 100, bat: season }
  const bad = { ...emptyBat(), pa: 8, ab: 8, k: 8 }, great = { ...emptyBat(), pa: 5, ab: 5, h: 5, hr: 5 }
  const play = (line: typeof bad) => updateForm(w, { batting: { [id]: line }, pitching: {} }, new Set())
  play(bad)
  expect(st.form).toBeGreaterThanOrEqual(-1.5)
  st.form = -5; easeSlump(st, 0)
  play(great)
  expect(st.form).toBeGreaterThanOrEqual(-4); expect(st.deep).toBe(true)
  play(great); play(great)
  expect(st.deep).toBeUndefined()
})

it('다시 올라온 선수는 이번에 올라온 뒤의 경기가 모자라면 강등하지 않는다', () => {
  const w = newWorld(1, { age: 23 })
  if (w.me.level !== 'MLB') moveMe(w, 'MLB')
  w.phase = 'season'; w.dayIndex = 50
  playedLog(w, 40)
  w.me.log!.push({ ...w.me.log![0], d: 45, club: clubKey(w.me.teamId, 'AAA') })
  applyFront(w, 'demote', '', () => {})
  expect(w.me.level).toBe('MLB')
})

it('쉰 선발이 없으면 셋업맨·클로저보다 롱릴리프를 먼저 세운다', () => {
  const w = newWorld(1), team = w.me.teamId
  buildSide(w, team, 'MLB', 0)
  const ids = w.clubs[clubKey(team, 'MLB')], arms = ids.filter(x => w.players[x].position === 'P')
  const first = buildSide(w, team, 'MLB', 0).startingPitcher.id
  const rest = [...arms].sort((a, b) => w.players[b].pitch!.stamina - w.players[a].pitch!.stamina)
  const rotation = rest.slice(0, 5), pen = rest.slice(5)
  expect(rotation).toContain(first)
  for (const x of rotation) w.status[x].availableFromDay = 99
  const long = pen[pen.length - 1]
  w.pen = { ...w.pen, [clubKey(team, 'MLB')]: { roles: Object.fromEntries(pen.map(x => [x, x === long ? 'long' : 'setup'])) } } as never
  expect(buildSide(w, team, 'MLB', 1).startingPitcher.id).toBe(long)
})

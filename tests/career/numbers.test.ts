import { currentItem, openDay, resolveItem } from '../../src/career/agenda'
import { ruleDecisions } from '../../src/career/decisions'
import { fixNumbers, numberOwners, RETIRED_NUMBERS, setMyNumber } from '../../src/career/numbers'
import { swapPlayers } from '../../src/career/roster'
import { clubKey } from '../../src/career/world'
import { fromJson } from '../../src/save'
import { newWorld } from './fixtures'

const clubNumbers = (w: ReturnType<typeof newWorld>, ids: string[]) => ids.map(id => w.status[id].number)

test('모든 클럽에서 번호는 1~99이고 겹치지 않으며 42는 아무도 쓰지 않는다', () => {
  const w = newWorld(3)
  for (const ids of Object.values(w.clubs)) {
    const ns = clubNumbers(w, ids)
    expect(ns.every(n => n! >= 1 && n! <= 99 && !RETIRED_NUMBERS.includes(n!))).toBe(true)
    expect(new Set(ns).size).toBe(ns.length)
  }
})
test('다시 돌려도 바뀌지 않고, 내 번호는 밀려나지 않는다', () => {
  const w = newWorld(3)
  const mine = w.status[w.me.playerId].number
  const before = JSON.stringify(w.status)
  fixNumbers(w)
  expect(JSON.stringify(w.status)).toBe(before)
  // 같은 클럽의 다른 선수가 내 번호를 가져도 내가 우선
  const other = w.clubs[clubKey(w.me.teamId, w.me.level)].find(id => id !== w.me.playerId)!
  w.status[other].number = mine
  fixNumbers(w)
  expect(w.status[w.me.playerId].number).toBe(mine)
  expect(w.status[other].number).not.toBe(mine)
})
test('이미 쓰는 번호와 영구 결번은 고를 수 없다', () => {
  const w = newWorld(3)
  w.me.numberAsk = 'moved'
  const owner = [...numberOwners(w).entries()].find(([, o]) => o.id !== w.me.playerId)!
  expect(setMyNumber(w, owner[0])).toContain(owner[1].name)
  expect(setMyNumber(w, 42)).toContain('영구 결번')
  expect(setMyNumber(w, 100)).not.toBeNull()
  expect(w.me.numberAsk).toBe('moved')
  const free = Array.from({ length: 99 }, (_, i) => i + 1).find(n => n !== 42 && !numberOwners(w).has(n))!
  expect(setMyNumber(w, free)).toBeNull()
  expect(w.status[w.me.playerId].number).toBe(free); expect(w.me.numberAsk).toBeUndefined()
})
test('구단이 바뀌면 등번호 항목이 면담 뒤에 뜨고 답하면 사라진다', async () => {
  const w = newWorld(1)
  await openDay(w, ruleDecisions)
  expect(w.agenda!.items.some(i => i.kind === 'number')).toBe(false)
  const me = w.players[w.me.playerId]
  const other = Object.keys(w.clubs).find(k => k.endsWith(`:${w.me.level}`) && !k.startsWith(`${w.me.teamId}:`))!
  swapPlayers(w, w.me.playerId, w.clubs[other].find(id => w.players[id].position === me.position)!)
  delete w.agenda
  await openDay(w, ruleDecisions)
  expect(w.me.numberAsk).toBe('moved')
  const kinds = w.agenda!.items.map(i => i.kind)
  expect(kinds.indexOf('number')).toBeGreaterThan(kinds.indexOf('chat'))
  while (currentItem(w)!.kind !== 'number') resolveItem(w, currentItem(w)!.id, w.me.chats!.length ? 'follow' : 'ok')
  const n = [...Array(99).keys()].map(i => i + 1).find(x => x !== 42 && !numberOwners(w).has(x))!
  expect(() => resolveItem(w, currentItem(w)!.id, 'pick:42')).toThrow()
  resolveItem(w, currentItem(w)!.id, `pick:${n}`)
  expect(w.status[w.me.playerId].number).toBe(n); expect(w.me.numberAsk).toBeUndefined()
})
test('저장하고 불러와도 번호가 같고, 예전 me.number는 옮겨진다', () => {
  const w = newWorld(2)
  const mine = w.status[w.me.playerId].number
  const loaded = fromJson(JSON.stringify(w))
  expect(loaded.ok && loaded.world.status[w.me.playerId].number).toBe(mine)
  const old = JSON.parse(JSON.stringify(w))
  delete old.status[w.me.playerId].number; delete old.status[w.me.playerId].numberClub; old.me.number = 77
  const migrated = fromJson(JSON.stringify(old))
  expect(migrated.ok && migrated.world.status[w.me.playerId].number).toBe(77)
  expect(migrated.ok && migrated.world.me.number).toBeUndefined()
})

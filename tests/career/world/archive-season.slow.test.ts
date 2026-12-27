import { expect, test } from 'vitest'
import { stepDay } from '../../../src/career/career'
import { ruleDecisions } from '../../../src/career/decisions'
import { levelStats } from '../../../src/career/level-stats'
import { levelBaselines } from '../../../src/career/metrics'
import { closeSeason } from '../../../src/career/archive'
import { sumSeasons } from '../../../src/career/world'
import { compress, loadWorld, saveWorld, SAVE_KEY, toJson } from '../../../src/save'
import { bigStore } from '../../../src/ui/store'
import { newWorld, REST } from '../../support/career'

test('정규시즌 전원 레벨별 합계와 보관소 왕복·크기', async () => {
  const w = newWorld(1), movements = new Set<string>()
  const mlb = () => new Set(Object.entries(w.clubs).filter(([k]) => k.endsWith(':MLB')).flatMap(([, ids]) => ids))
  let before = mlb(), up = 0, down = 0
  for (let d = 0; w.phase === 'season' && d < 400; d++) {
    await stepDay(w, REST, ruleDecisions, { fast: true })
    const now = mlb()
    for (const id of now) if (!before.has(id)) { up++; movements.add(id) }
    for (const id of before) if (!now.has(id)) down++
    before = now
  }
  expect(w.phase).toBe('postseason')
  expect(up).toBeGreaterThan(0)
  expect(down).toBeGreaterThan(0)
  const base = levelBaselines(w)
  console.log('MLB 진입·이탈·진입 인원', up, down, movements.size, '평균', base)
  const main = await compress(toJson(w))
  console.log('정규시즌 종료 본 저장', main.length)
  for (const [id, total] of Object.entries(w.stats)) {
    const rows = levelStats(w, id)
    const sum = sumSeasons(rows.map(r => ({ ...r, teamId: '', year: w.year })))
    // 수비 기대 아웃만 실수다. 레벨별 합산 순서가 달라질 때의 부동소수점 끝자리 차이만 허용한다.
    for (const [pos, line] of Object.entries(sum.fld ?? {})) {
      expect(line.xo).toBeCloseTo(total.fld![pos].xo, 10)
      line.xo = total.fld![pos].xo
    }
    expect(sum, id).toEqual(total)
    if (id === w.me.playerId) for (const r of rows) {
      const split = sumSeasons(w.me.splits!.filter(s => s.year === w.year && s.level === r.level))
      for (const [pos, line] of Object.entries(split.fld ?? {})) { expect(line.xo).toBeCloseTo(r.stat.fld![pos].xo, 10); line.xo = r.stat.fld![pos].xo }   // 위와 같은 끝자리 차이
      expect(r.stat).toEqual(split)
    }
  }

  const data = new Map<string, string>()
  const store = await bigStore({ getItem: () => null, setItem() {}, removeItem() {} }, {
    get: async k => data.get(k), put: async (k, v) => { data.set(k, v) }, delete: async k => { data.delete(k) },
  })
  const start = performance.now()
  closeSeason(w)
  const year = w.year++
  w.stats = {}; delete w.left; delete w.played; delete w.short
  const packed = await compress(JSON.stringify(w.pendingYears![year]))
  console.log('시즌 원본 압축', packed.length, '생성·압축 ms', Math.round(performance.now() - start))
  const write = performance.now()
  await saveWorld(store, w)
  console.log('보관소와 본 저장 쓰기 ms', Math.round(performance.now() - write))
  expect(data.get(SAVE_KEY + '-archive-' + year)?.length).toBe(packed.length)
  const loaded = await loadWorld(store)
  if (!loaded?.ok) throw Error()
  expect(loaded.world.history).toEqual(w.history)
  expect(loaded.world.recentYears![0].lg).toEqual(base)
  expect(main.length).toBeLessThanOrEqual(2_200_000)   // 압축 본 저장 예산(IndexedDB라 브라우저 한도와는 별개). 부상이 실제 수준이라 메이저에서 뛰는 선수가 많다
}, 300_000)

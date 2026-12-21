import { tickForm } from '../../src/career/streak'
import { newWorld } from './fixtures'

test('올 시즌 한 경기도 안 뛴 선수에게는 까닭 없는 감도 생기지 않는다', () => {
  const w = newWorld(1); w.phase = 'season'
  for (let d = 0; d < 150; d++) { w.dayIndex = d; tickForm(w) }
  expect(Object.values(w.status).filter(s => s.form !== undefined)).toEqual([])
})

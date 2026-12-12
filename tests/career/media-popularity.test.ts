import { expect, test } from 'vitest'
import { stepDay } from '../../src/career/career'
import { ruleDecisions } from '../../src/career/decisions'
import { newWorld } from './fixtures'

test('기사 뒤에 인기도 변화를 붙인다', async () => {
  const w = newWorld(1)
  const d = { ...ruleDecisions, media: async () => ({ line: '기사 한 줄', popularityDelta: 3 }) }
  let text = ''
  for (let i = 0; i < 60 && !text; i++) text = (await stepDay(w, { kind: 'rest' }, d)).events.find(e => e.from === 'media')?.text ?? ''
  expect(text).toBe('기사 한 줄 (인기도 +3)')
})

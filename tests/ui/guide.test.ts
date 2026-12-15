import { expect, test } from 'vitest'
import { guideSections } from '../../src/ui/guide'

test('안내는 짧은 글과 그림 종류로 이루어지고 빈 항목이 없다', () => {
  const s = guideSections(), text = s.flatMap(x => x.lines).join('\n')
  expect(s.map(x => x.title)).toEqual(expect.arrayContaining(['능력치와 종합', '피로와 휴식', '역할과 육성 계획']))
  expect(s.every(x => x.title && x.lines.length > 0 && x.lines.length <= 2 && x.lines.every(Boolean))).toBe(true)
  expect(s.filter(x => x.visual).length).toBe(s.length)
  expect(text).toContain('20~80점')
})

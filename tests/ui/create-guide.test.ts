import { expect, test } from 'vitest'
import { CREATE_GUIDE } from '../../src/ui/create-guide'
import { MY_POS_FAR, MY_POS_SPLIT } from '../../src/career/generate'

test('선수 만들기 안내는 네 단계(기본 정보·포지션·능력치·확인)이고 포지션 숙련도는 규칙 값 그대로 적는다', () => {
  expect(CREATE_GUIDE.map(g => g.title)).toEqual(['기본 정보', '포지션·스타일', '능력치', '확인·입단 제안'])
  const pos = CREATE_GUIDE[1].lines.join(' ')
  for (const v of [MY_POS_SPLIT[2][1], MY_POS_SPLIT[3][1], MY_POS_FAR[2], MY_POS_FAR[3]]) expect(pos).toContain(String(v))
})

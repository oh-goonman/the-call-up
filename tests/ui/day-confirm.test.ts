import { ownButtons } from '../../src/ui/screens/day'

test('결과를 보여 주는 중인 항목은 자기 확인 버튼을 숨겨 확인 버튼이 겹치지 않는다', () => {
  expect(ownButtons(true, 'camp-1', undefined)).toBe(true)      // 결과 확인이 끝난 뒤의 현재 항목은 자기 버튼을 둔다
  expect(ownButtons(true, 'camp-1', 'camp-1')).toBe(false)      // 결과를 보여 주는 중: 아래 '확인' 하나만
  expect(ownButtons(true, 'camp-2', 'camp-1')).toBe(true)       // 다른 항목의 결과를 보는 중이어도 이 항목이 현재면 그대로
  expect(ownButtons(false, 'camp-1', undefined)).toBe(false)    // 현재 항목이 아니면 버튼이 없다
})

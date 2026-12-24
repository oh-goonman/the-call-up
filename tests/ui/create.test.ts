import { expect, test } from 'vitest'
import { basicsError } from '../../src/ui/screens/create'

const input = {
  name: '김테스트', position: 'SS' as const, nationality: 'KOR' as const, age: 19, heightCm: 180, weightKg: 80, bats: 'R' as const, throws: 'R' as const,
  batStyles: { s1: 'contact' as const, s2: 'speed' as const, s3: 'calm' as const }, pitchStyles: null,
}

test('첫 단계는 이름과 신체 값이 맞아야 넘어간다', () => {
  expect(basicsError(input)).toBeNull()
  expect(basicsError({ ...input, name: '  ' })).toBe('이름을 입력하세요')
  expect(basicsError({ ...input, age: 50 })).toBe('나이는 16~40의 정수여야 합니다')
  expect(basicsError({ ...input, heightCm: 100 })).toBe('키는 150~220cm여야 합니다')
})

import { pitchError } from '../../src/ui/screens/create'
test('투수는 구종을 규칙에 맞게 골라야 다음 단계로 넘어간다(처음에는 아무것도 고르지 않은 상태)', () => {
  const pitcher = { ...input, position: 'P' as const, pitchStyles: { s1: 'power' as const, s2: 'aggressive' as const, s3: 'strikeout' as const, s5: 'fastball' as const } }
  expect(pitchError(pitcher)).toContain('2~4개')                                           // 처음(고르지 않음)
  expect(pitchError({ ...pitcher, pitches: [] })).toContain('2~4개')
  expect(pitchError({ ...pitcher, pitches: ['slider', 'curve'] })).toContain('패스트볼')    // 규칙 위반
  expect(pitchError({ ...pitcher, pitches: ['four', 'slider'] })).toBeNull()
  expect(pitchError(input)).toBeNull()                                                       // 타자는 해당 없음
})

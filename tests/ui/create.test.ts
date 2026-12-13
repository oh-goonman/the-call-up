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

import { defineConfig } from 'vitest/config'

/** 이름이 .slow.test.ts인 시험: 시즌을 통째로 돌거나 경기를 수천 번 돌린다. 평소(npm test)에는 빼고, 월드가 바뀌는 변경을 푸시하기 전에 npm run test:slow로 돌린다 */
const SLOW = 'tests/**/*.slow.test.ts'

export default defineConfig({
  test: {
    globals: true,
    testTimeout: 120_000, // 월드 생성·시즌 시뮬레이션 테스트가 많아 병렬 부하에서 5초를 넘길 수 있다
    projects: [
      { extends: true, test: { name: 'fast', include: ['tests/**/*.test.ts'], exclude: [SLOW] } },
      { extends: true, test: { name: 'slow', include: [SLOW] } },
    ],
  },
})

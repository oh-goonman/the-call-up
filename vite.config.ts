import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], globals: true, testTimeout: 120_000 }, // 월드 생성·시즌 시뮬레이션 테스트가 많아 병렬 부하에서 5초를 넘길 수 있다
})

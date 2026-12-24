import { TOUR } from '../../src/ui/tour'

test('화면 안내: 메뉴의 모든 화면(하루~설정)을 한 번씩, 메뉴 순서대로 안내한다', () => {
  expect(TOUR.map(s => s.screen)).toEqual(['day', 'schedule', 'records', 'league', 'roster', 'market', 'agent', 'analysis', 'inbox', 'settings'])
  for (const s of TOUR) { expect(s.title).not.toBe(''); expect(s.lines.length).toBeGreaterThan(0) }
})

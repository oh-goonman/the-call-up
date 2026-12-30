import { expect, test } from 'vitest'
import { competitionFor } from '../../src/career/competition'
import { createMyPlayer } from '../../src/career/generate'
import { clubKey, myRng } from '../../src/career/world'
import { LEVELS, TEAMS } from '../../src/data/teams'
import type { Player } from '../../src/sim/types'

test('메이저 주전은 당장 경쟁이 아니라 메이저 벽에 든다', () => {
  const me = createMyPlayer(myRng(0), { name: '나', age: 19, heightCm: 183, weightKg: 85, nationality: 'KOR', position: 'SS', bats: 'R', throws: 'R', batStyles: { s1: 'contact', s2: 'smallball', s3: 'calm', s5: 'balanced' } } as never, 'ROK')
  const clubs = Object.fromEntries(TEAMS.flatMap(t => LEVELS.map(l => [clubKey(t.id, l), [] as string[]]))) as Record<ReturnType<typeof clubKey>, string[]>
  const star: Player = { ...me, id: 'star', age: 26 }
  const [a, b] = TEAMS
  clubs[clubKey(a.id, 'MLB')] = ['star']
  const of = (level: 'ROK' | 'MLB') => competitionFor(1, me, level, { star }, clubs, () => 5)
  expect([of('ROK')(a.id).wall, of('ROK')(b.id).wall]).toEqual(['high', 'mid'])
  expect(of('ROK')(a.id).score).toBe(of('ROK')(b.id).score)
  expect(of('MLB')(a.id)).toMatchObject({ tier: 'high', rivals: 1 })
  expect(of('MLB')(a.id).wall).toBeUndefined()
})

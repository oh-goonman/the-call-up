import { expect, test } from 'vitest'
import { byPosition } from '../../src/ui/screens/roster'
import type { SquadPlayer } from '../../src/ui/format'

test('선수단은 포지션순, 같은 포지션은 종합순', () => {
  const p = (position: string, ovr: number) => ({ position, ovr }) as SquadPlayer
  const rows = [p('지명타자', 80), p('1루수', 50), p('투수', 40), p('1루수', 70), p('포수', 60)]
  expect(rows.sort(byPosition).map(r => `${r.position}${r.ovr}`)).toEqual(['투수40', '포수60', '1루수70', '1루수50', '지명타자80'])
})

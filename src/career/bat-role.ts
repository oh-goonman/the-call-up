import type { BatRole } from './batting-order'
import type { Era } from './staff'

/** 감독 성향이 보는 보직의 무게. 데이터 야구는 2번이 최고 타자 자리고, 나머지는 중심 타선이다 */
const WEIGHT: Record<Era, Record<BatRole, number>> = {
  classic: { core: 3, leadoff: 2, table: 2, lower: 1 },
  specialist: { core: 3, leadoff: 2, table: 2, lower: 1 },
  analytic: { table: 3, core: 2, leadoff: 2, lower: 1 },
}

/** 보직으로 옮길 때 서는 타순. 무게가 같으면 앞에 적힌 쪽 */
const SLOT: Record<BatRole, number> = { table: 2, leadoff: 1, core: 5, lower: 7 }

/** 타자 보직이 바뀔 때의 대사 틀과 방향. 대사와 근거 체크리스트가 같은 방향을 쓴다. 무게가 같은 보직끼리는 올라간 것으로 본다 */
export function batMove(from: BatRole, to: BatRole, era: Era): { line: string; down: boolean } {
  const down = WEIGHT[era][to] < WEIGHT[era][from]
  return { down, line: down ? (to === 'lower' ? 'slot.down' : 'slot.back') : to === 'core' ? 'slot.core' : to === 'lower' ? 'slot.up' : 'slot.table' }
}

/** 타순 요청이 옮겨 갈 타순. 올리기는 한 단계 더 무겁게 보는 보직, 내리기는 하위 타선. 더 갈 곳이 없으면 null */
export function batTarget(role: BatRole, dir: 'up' | 'down', era: Era): number | null {
  if (dir === 'down') return role === 'lower' ? null : 7
  const heavier = (Object.keys(SLOT) as BatRole[]).filter(r => WEIGHT[era][r] > WEIGHT[era][role])
  const next = heavier.sort((a, b) => WEIGHT[era][a] - WEIGHT[era][b])[0]
  return next ? SLOT[next] : null
}

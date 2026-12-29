import type { BatRole } from './batting-order'
import type { Era } from './staff'

/** 감독 성향이 보는 보직의 무게. 데이터 야구는 2번이 최고 타자 자리고, 나머지는 중심 타선이다 */
const WEIGHT: Record<Era, Record<BatRole, number>> = {
  classic: { core: 3, leadoff: 2, table: 2, lower: 1 },
  specialist: { core: 3, leadoff: 2, table: 2, lower: 1 },
  analytic: { table: 3, core: 2, leadoff: 2, lower: 1 },
}

/** 타자 보직이 바뀔 때의 대사 틀과 방향. 대사와 근거 체크리스트가 같은 방향을 쓴다. 무게가 같은 보직끼리는 올라간 것으로 본다 */
export function batMove(from: BatRole, to: BatRole, era: Era): { line: string; down: boolean } {
  const down = WEIGHT[era][to] < WEIGHT[era][from]
  return { down, line: down ? (to === 'lower' ? 'slot.down' : 'slot.back') : to === 'core' ? 'slot.core' : to === 'lower' ? 'slot.up' : 'slot.table' }
}

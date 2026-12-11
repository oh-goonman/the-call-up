import { TEAMS } from '../data/teams'
import { marketValue, salaryOf } from './market'
import { openArbitration, openFreeAgency } from './my-contract'
import { serviceYears } from './roster'
import { ARB_MIN_SERVICE, FA_SERVICE_YEARS, MIN_SALARY_K } from './rules'
import type { World } from './world'

/** FA가 된다. 보류된 트레이드와 남은 선택은 없던 일. */
function goFree(world: World): void {
  world.me.freeAgent = true; world.me.pendingTrade = null; world.me.choice = null
}

/** 내 계약 만료: 서비스 6년 이상은 FA, 3~5년은 조정, 그 아래는 최저 1년. 40인 밖이면 FA 자격(6년·마이너 계약)만 본다. */
export function expireMine(world: World): 'freeAgent' | 'arbitration' | 'renewed' | 'kept' {
  const id = world.me.playerId, st = world.status[id], svc = serviceYears(st)
  const old = salaryOf(world, id), inForty = TEAMS.some(t => world.forty[t.id].includes(id))
  const free = svc >= FA_SERVICE_YEARS || (!inForty && !!st.contract?.minor)
  st.contract = { salaryK: old, yearsLeft: 1 }
  if (free) {
    // 소속 구단에 1년 묶어 둔 채 시장에 나간다. 팀 선택은 signWith
    if (!world.me.retired) goFree(world)
    return 'freeAgent'
  }
  if (!inForty) return 'kept'
  if (svc >= ARB_MIN_SERVICE) { openArbitration(world); return 'arbitration' }
  st.contract = { salaryK: MIN_SALARY_K + 40 * svc, yearsLeft: 1 }
  return 'renewed'
}

/** yes = 행사(옵션 행사 / 옵트아웃 / outright 거부). */
export function respondChoice(world: World, yes: boolean): void {
  const choice = world.me.choice
  if (!choice) return
  world.me.choice = null
  const id = world.me.playerId, st = world.status[id]
  if (choice.kind === 'option') {
    const { option, noTrade, noDemotion } = st.contract!
    if (yes) st.contract = { salaryK: option!.salaryK, yearsLeft: 1, ...(noTrade && { noTrade }), ...(noDemotion && { noDemotion }) }
    else expireMine(world)
  } else if (choice.kind === 'optout' && yes) {
    st.contract = { salaryK: salaryOf(world, id), yearsLeft: 1 }
    goFree(world)
  } else if (choice.kind === 'outright' && yes) {
    st.contract = { salaryK: Math.max(MIN_SALARY_K, salaryOf(world, id)), yearsLeft: 1 }
    world.me.talks = []
    goFree(world)
    openFreeAgency(world)
  }
}

/** 답이 없으면: 옵션은 옵션 연봉이 시장 가치 이상일 때만 행사, 나머지는 하지 않는다. */
export function defaultChoice(world: World): void {
  const id = world.me.playerId, option = world.status[id].contract?.option
  respondChoice(world, world.me.choice?.kind === 'option' && !!option && option.salaryK >= marketValue(world, id))
}

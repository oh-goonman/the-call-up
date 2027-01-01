import { fromRole, type Note } from './news'
import { renewMinorContract } from './minor-contract'
import { TEAMS } from '../data/teams'
import { marketValue, salaryOf } from './market'
import { openArbitration, openFreeAgency } from './my-contract'
import { arbEligible, serviceYears } from './roster'
import { addNews, type Choice, type World } from './world'
import { FA_SERVICE_YEARS, MIN_SALARY_K, MINOR_OPTOUT_DATES, MINOR_OPTOUT_SERVICE, OFFSEASON } from './rules'
import { dateOfDay } from './schedule'

/** 계약을 풀고 FA 시장에 나간다 */
export function declareFree(world: World, deadline?: number): void {
  const id = world.me.playerId
  world.status[id].contract = { salaryK: Math.max(MIN_SALARY_K, salaryOf(world, id)), yearsLeft: 1 }
  world.me.talks = []
  goFree(world)
  openFreeAgency(world, deadline)
}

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
  if (arbEligible(world, id)) { openArbitration(world); return 'arbitration' }
  st.contract = { salaryK: MIN_SALARY_K + 40 * svc, yearsLeft: 1 }
  return 'renewed'
}

/** 옵트아웃 날짜에 서비스 연차가 찬 마이너 계약 선수에게 선택지를 낸다. */
export function offerMinorOptout(world: World, note: Note): void {
  const me = world.me, st = world.status[me.playerId], d = dateOfDay(world.dayIndex)
  if (me.retired || me.freeAgent || me.level === 'MLB' || (me.choice && me.choice.kind !== 'minorOptout')) return
  if (!st.contract?.minor || serviceYears(st) < MINOR_OPTOUT_SERVICE) return
  if (!MINOR_OPTOUT_DATES.some(x => x.month === d.month && x.day === d.dom)) return
  askMinorOptout(world, note)
}

export function askMinorOptout(world: World, note: Note): void {
  world.me.choice = { kind: 'minorOptout' }
  note('consent', '마이너 계약을 옵트아웃하고 FA가 될 수 있습니다. 답하지 않으면 계약을 유지합니다')
}

const OUTCOME: Record<Choice['kind'], [yes: string, no: string, bio: string]> = { // bio는 '예'만 약력에 남는다
  option: ['옵션을 행사했습니다', '옵션을 행사하지 않았습니다', '계약 옵션 행사'],
  optout: ['옵트아웃해 FA가 됐습니다', '옵트아웃하지 않고 계약을 유지합니다', '옵트아웃 (FA)'],
  outright: ['아웃라이트를 거부해 FA가 됐습니다', '아웃라이트를 받아들여 마이너에 남습니다', '아웃라이트 거부 (FA)'],
  minorOptout: ['마이너 계약을 옵트아웃해 FA가 됐습니다', '마이너 계약을 유지합니다', '마이너 계약 옵트아웃 (FA)'],
  minorFA: ['마이너 FA를 선언했습니다', '팀에 남습니다', '마이너 FA 선언'],
  qo: ['퀄리파잉 오퍼를 수락했습니다', '퀄리파잉 오퍼를 거절했습니다', '퀄리파잉 오퍼 수락'],
}

/** yes = 행사(옵션 행사 / 옵트아웃 / outright 거부 / 마이너 계약 옵트아웃 / QO 수락). */
export function respondChoice(world: World, yes: boolean): void {
  const choice = world.me.choice
  if (!choice) return
  world.me.choice = null
  const id = world.me.playerId, st = world.status[id]
  if (choice.kind === 'minorFA' && !yes) renewMinorContract(world, id, 1)
  // '아니오'는 옵션·QO만 계약이 달라진다
  addNews(world, OUTCOME[choice.kind][yes ? 0 : 1], 'mine', yes || choice.kind === 'option' || choice.kind === 'qo', { ...fromRole(world, 'front'), bio: yes ? OUTCOME[choice.kind][2] : '' })
  if (choice.kind === 'option') {
    const { option, noTrade, noDemotion } = st.contract!
    if (yes) st.contract = { salaryK: option!.salaryK, yearsLeft: 1, ...(noTrade && { noTrade }), ...(noDemotion && { noDemotion }) }
    else expireMine(world)
  } else if (choice.kind === 'qo' && yes) {
    st.contract = { salaryK: world.qoK, yearsLeft: 1 }
    world.me.freeAgent = false
    delete st.qoFrom
  } else if (choice.kind === 'optout' && yes) {
    st.contract = { salaryK: salaryOf(world, id), yearsLeft: 1 }
    goFree(world)
  } else if ((choice.kind === 'outright' || choice.kind === 'minorOptout' || choice.kind === 'minorFA') && yes) {
    declareFree(world, choice.kind === 'minorFA' ? OFFSEASON.weeks - 1 : undefined)
  }
}

/** 답이 없으면: 옵션은 옵션 연봉이 시장 가치 이상일 때만 행사, 나머지는 하지 않는다. */
export function defaultChoice(world: World): void {
  const id = world.me.playerId, option = world.status[id].contract?.option
  respondChoice(world, world.me.choice?.kind === 'option' && !!option && option.salaryK >= marketValue(world, id))
}

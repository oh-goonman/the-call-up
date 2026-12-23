import { joinText } from '../util'
import { coachOf, type Era } from './staff'
import type { World } from './world'

/**
 * 코치의 말투: 성향은 직접 보이지 않고 한마디와 요청 의견에서 드러난다.
 * 한마디는 지도 방식(내 포지션에 맞는 쪽)과, 훈련 강도가 보통이 아니면 강도, 아니면 육성 철학이 맞는 나이일 때 철학을 한 문장씩 붙인다.
 */
const METHOD: Record<Era, string> = {
  classic: '기본기를 반복하는 게 제일입니다.',
  specialist: '한 가지 기술씩 집중해서 다듬읍시다.',
  analytic: '수치로 확인하면서 고쳐 갑시다.',
}
const INTENSITY = { hard: '훈련은 충분히 해야 늡니다.', normal: '', soft: '몸이 먼저입니다. 무리하지 맙시다.' } as const

/** 코치 한마디 끝에 붙는 성향 문장들 */
export function coachFlavor(world: World): string {
  const { style } = coachOf(world, world.me.teamId), age = world.players[world.me.playerId].age
  const method = world.players[world.me.playerId].position === 'P' ? style.pitching : style.hitting
  const last = style.intensity !== 'normal' ? INTENSITY[style.intensity]
    : style.focus === 'youth' && age <= 25 ? '젊을 때 기본을 잡아 두면 오래 갑니다.'
    : style.focus === 'veteran' && age >= 30 ? '쌓은 경험을 살려 효율적으로 갑시다.' : ''
  return joinText(METHOD[method], last)
}

/** 요청 의견에 붙는 말투(찬반은 그대로이고 한 마디만 다르다) */
export function coachTone(world: World): string {
  const { intensity } = coachOf(world, world.me.teamId).style
  return intensity === 'hard' ? '강하게 가더라도 ' : intensity === 'soft' ? '무리하지 않는 쪽으로, ' : ''
}

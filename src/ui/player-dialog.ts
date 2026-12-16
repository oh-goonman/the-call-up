import type { World } from '../career/world'
import { h } from './dom'
import { playerInfo } from './format'
import { openDialog } from './modal'

/** 선수 이름을 눌렀을 때 뜨는 간단 정보 */
export function showPlayer(w: World, id: string): void {
  const info = playerInfo(w, id)
  openDialog('ask player', info?.name ?? '선수 정보',
    h('h3', {}, info?.name ?? '선수 정보'),
    info ? h('dl', {}, ...info.rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : h('p', {}, '이 선수의 정보를 찾을 수 없습니다.'))
}

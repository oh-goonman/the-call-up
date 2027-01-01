import { ADMIN_SLOTS, clearArchives, currentSlot, freeSlot, replaceGame, importGame, hasSave, lastSlot, loadWorld, SAVE_KEYS, SAVE_MESSAGES, useSlot } from '../../save'
import type { Ctx } from '../app'
import { ask, askAdmin } from '../ask'
import { createPreset } from '../../career/admin-player'
import { h, kvRow } from '../dom'
import { emblem, nationEmblem } from '../emblem'
import { saveSummary } from '../format'
import { introNav } from '../shell'

const FULL = `저장 ${SAVE_KEYS.length}칸이 모두 찼습니다. 저장을 하나 삭제하세요.`

async function resume(ctx: Ctx, slot: number): Promise<void> {
  const r = await loadWorld(ctx.store, slot)
  if (!r) return ctx.say('저장된 게임이 없습니다')
  if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
  useSlot(ctx.store, slot); ctx.setWorld(r.world); ctx.go('day')
}

/** 저장은 압축돼 있어 읽는 데 시간이 걸린다. 빈 칸을 먼저 놓고 채운다. */
function savedInfo(ctx: Ctx, slot: number): HTMLElement {
  const box = h('section', { className: 'slot' }, h('h3', {}, `저장 ${slot + 1}`))
  if (!hasSave(ctx.store, slot)) { box.append(h('p', { className: 'note' }, '비어 있음')); return box }
  // 깨진 저장도 지울 수 있어야 한다. 메모리의 게임도 버려야 자동 저장이 되살리지 않는다
  const remove = () => h('button', { className: 'danger', onclick: async () => {
    if (!await ask(`저장 ${slot + 1}을 삭제할까요? 되돌릴 수 없습니다.`, '삭제')) return
    const playing = slot === currentSlot(ctx.store)
    await ctx.store.removeItem(SAVE_KEYS[slot])
    if (playing) ctx.setWorld(null)
    ctx.say('') // 다 찼다는 알림이 남지 않게 지운다
  } }, '삭제')
  void loadWorld(ctx.store, slot).then(r => {
    if (!r) return
    if (!r.ok) return box.append(h('p', { className: 'note' }, SAVE_MESSAGES[r.reason]), h('div', { className: 'row' }, remove()))
    const s = saveSummary(r.world)
    const row = kvRow
    box.append(h('table', {}, h('tbody', {}, row('선수', s.player),
      row('소속', ...(s.nation ? [nationEmblem(s.nation)] : r.world.me.retired || r.world.me.freeAgent ? [] : [emblem(s.teamId)]), s.team), row('시점', s.when))), h('div', { className: 'row' }, h('button', { className: 'primary', onclick: () => resume(ctx, slot) }, '이어하기'), remove()))
  })
  return box
}

/** 저장 파일을 골라 게임을 되살리는 숨은 입력 칸. slot은 넣을 칸(-1이면 빈 칸 없음) */
export const savePicker = (ctx: Ctx, slot: () => number): HTMLElement =>
  h('input', { type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const r = await importGame(await file.text())
      if (!r.ok) return ctx.say(SAVE_MESSAGES[r.reason])
      const n = slot()
      if (n < 0) return ctx.say(FULL)
      try { await replaceGame(ctx.store, n, r.world) } catch { return ctx.say(SAVE_MESSAGES.full) }
      useSlot(ctx.store, n); ctx.setWorld(r.world); ctx.go('day')
    } })

/** 비밀번호는 실수로 들어가는 것을 막는 정도다 */
const ADMIN_PASSWORD = 'admin'
async function enterAdmin(ctx: Ctx): Promise<void> {
  const answer = await askAdmin()
  if (!answer) return
  if (answer.password !== ADMIN_PASSWORD) return ctx.say('비밀번호가 다릅니다')
  const slot = ADMIN_SLOTS[answer.kind], r = await loadWorld(ctx.store, slot)
  useSlot(ctx.store, slot)
  if (r && !r.ok) await clearArchives(ctx.store, slot) // 읽을 수 없는 시험 게임은 새로 만든다
  ctx.setWorld(r?.ok ? r.world : createPreset(answer.kind))
  ctx.go('admin')
}

/** 처음 화면의 남색 메뉴. 처음 화면에서 연 설정도 이 메뉴를 그대로 쓴다(onSettings면 설정이 눌린 상태) */
export function startNav(ctx: Ctx, onSettings = false): HTMLElement {
  const pick = savePicker(ctx, () => freeSlot(ctx.store)), last = lastSlot(ctx.store)
  const ifRoom = (go: () => void) => () => freeSlot(ctx.store) < 0 ? ctx.say(FULL) : go()
  return introNav(
    h('button', { className: 'tab', onclick: ifRoom(() => ctx.go('onboard')) }, '새 게임'),
    h('button', { className: 'tab', disabled: last < 0, onclick: () => resume(ctx, last) }, '이어하기'),
    h('button', { className: 'tab', onclick: ifRoom(() => pick.click()) }, '파일 불러오기'), pick,
    h('button', { className: 'tab', onclick: () => void enterAdmin(ctx) }, '관리자 모드'),
    h('button', { className: onSettings ? 'tab on' : 'tab', 'aria-current': onSettings ? 'page' : undefined, onclick: () => ctx.go('settings') }, '설정'))
}

export function renderStart(ctx: Ctx): HTMLElement[] {
  return [startNav(ctx),
    h('main', { className: 'intro' }, h('p', {}, '선수 한 명으로 입단부터 은퇴까지, 하루씩 시즌을 보냅니다.'), ...SAVE_KEYS.map((_, i) => savedInfo(ctx, i)))]
}

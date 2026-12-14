import { teamDisplayName, TEAMS } from '../../data/teams'
import { overall } from '../../career/overall'
import { POSITION_KO } from '../../career/rules'
import { clubKey } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { emblem } from '../emblem'
import { rosterRows } from '../format'
import { intlTabs, renderIntlRoster, showNation } from '../tournament'

export function renderRoster(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  if (showNation(ctx)) return renderIntlRoster(ctx)
  const club = w.clubs[clubKey(w.me.teamId, w.me.level)].map(id => w.players[id])
  return h('main', {},
    h('h2', {}, '선수단'),
    intlTabs(ctx),
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, emblem(w.me.teamId), `내 클럽 명단 — ${teamDisplayName(w.me.teamId, w.me.level)}`),
    table(['이름', '포지션', '나이', '종합', '상태'], club.map(p => [p.id === w.me.playerId ? `★ ${p.name}` : p.name, p.position === 'P' ? '투수' : POSITION_KO[p.position], p.age, Math.round(overall(p)), w.status[p.id].injury ? '부상' : ''])),
    ), h('div', {},
    h('h3', {}, emblem(w.me.teamId), `40인 명단 — ${TEAMS.find(t => t.id === w.me.teamId)!.nameKo}`),
    table(['이름', '포지션', '나이', '소속', '상태', '서비스', '옵션'], rosterRows(w, w.me.teamId).map(r => [r.name, r.position, r.age, r.level, r.status, `${r.serviceYears}년`, `${r.optionsLeft}년`])))))
}

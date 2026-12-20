import { formatBatLine, formatEntry, formatPitchLine, formLevel, injuryRows, ratingRows, roleChips } from '../format'
import { shownRole } from '../../career/role'
import { chipRow } from '../chips'
import { recordTables } from '../records'
import type { Ctx } from '../app'
import { h, table } from '../dom'

// 화면을 다시 그려도 펼친 상태가 남는다
let showAdvanced = false

export function renderRecords(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.players[w.me.playerId]
  const { head: names, tips, season, career, post, titles, intl, afl, advanced } = recordTables(w)
  const form = formLevel(w)
  // 표마다 새 노드가 필요하다
  const head = () => names.map(n => h('abbr', { 'data-tip': tips[n], tabIndex: 0 }, n))
  return h('main', {},
    h('h2', {}, `${me.name} 기록`),
    h('p', {}, `입단: ${formatEntry(w.me.entry)}`),
    h('h3', {}, '시즌 기록'),
    season.length ? table(['연도', '소속', '레벨', ...head()], season) : h('p', {}, '아직 출전 기록이 없습니다.'),
    w.me.rehabStat ? h('p', {}, `올 시즌 재활 경기 ${w.me.rehabStat.g}경기(시즌 기록에는 넣지 않습니다): ${me.position === 'P' ? formatPitchLine(w.me.rehabStat.pitch) : formatBatLine(w.me.rehabStat.bat)}`) : null,
    advanced.rows.length ? h('details', { open: showAdvanced, ontoggle: (e: Event) => { showAdvanced = (e.target as HTMLDetailsElement).open } },
      h('summary', {}, '세부 지표'),
      table(['연도', '소속', '레벨', ...advanced.head.map(n => h('abbr', { 'data-tip': advanced.tips[n], tabIndex: 0 }, n))], advanced.rows)) : null,
    post.length || titles.length ? h('h3', {}, '포스트시즌 기록') : null,
    titles.length ? h('p', {}, titles.join(' · ')) : null,
    post.length ? table(['연도', '소속', '레벨', ...head()], post) : null,
    afl.length ? h('h3', {}, '애리조나 가을 리그') : null,
    afl.length ? table(['연도', '팀', '성적', ...head()], afl) : null,
    intl.length ? h('h3', {}, '국제전') : null,
    intl.length ? table(['연도', '대회', '나라', '성적', ...head()], intl) : null,
    h('h3', {}, '통산 기록'),
    career.length ? table(['레벨', ...head()], career) : h('p', {}, '아직 출전 기록이 없습니다.'),
    season.some(r => r[2] === '-') ? h('p', { className: 'note' }, '레벨이 -인 줄은 구단별로 나눠 적기 전의 기록이라 승·패·세이브 등이 없습니다.') : null,
    h('div', { className: 'cols' }, h('div', {},
    h('h3', {}, '수상'), w.me.awards.length ? h('ul', {}, ...w.me.awards.map(a => h('li', {}, a))) : h('p', {}, '아직 수상 기록이 없습니다.'),
    h('h3', {}, '부상 이력'), w.me.injuries?.length ? table(['날짜', '부상', '결장', '부상자 명단'], injuryRows(w)) : h('p', {}, '아직 부상 기록이 없습니다.')
    ), h('div', {},
    h('h3', {}, '능력치'), h('p', {}, '경기력', h('span', { className: `form-chip ${form.tone}` }, form.label)), chipRow(roleChips(shownRole(w) ?? {})),
      table(['능력치', '값', '지난 시즌 대비', '입단 대비', '다음 1점'], ratingRows(w)))))
}

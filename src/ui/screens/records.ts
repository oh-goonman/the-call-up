import { POSITION_KO } from '../../career/rules'
import type { FieldPosition } from '../../sim/types'
import { headOf } from '../../career/checks'
import { ARM_DESC, ARM_KO, armSlotOf } from '../../sim/arm-slot'
import { radarChart } from '../radar'
import { myRatings, type Rating, type World } from '../../career/world'
import { careerLog, contractLine, formatBatLine, formatEntry, formatPitchLine, formLevel, injuryRows, newsWhen, ratingRows, roleChips } from '../format'
import { isFreeAgent } from '../../career/my-contract'
import { shownRole } from '../../career/role'
import { archiveAt, archiveYears } from '../../save'
import { pagedTable } from '../paged'
import { dropdown } from '../dropdown'
import { showPlayer } from '../player-dialog'
import { keyStats, recordTables } from '../records'
import { tabBar, tabbed } from '../shell'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { pressLevel } from '../../career/pressure'
import { emptyPitchStat, pitchLine } from '../../career/pitch-stat'
import { gradeName, gradeProgress } from '../../sim/grade'
import { FAMILY_KO, PITCH_INFO, repertoireOf, type PitchType } from '../../sim/repertoire'

// 화면을 다시 그려도 고른 탭이 남는다
let tab: 'stats' | 'ratings' | 'history' | 'archive' = 'stats'
const TABS = [['stats', '기록'], ['ratings', '능력치'], ['history', '이력'], ['archive', '기록 보관소']] as const

export function renderRecords(ctx: Ctx): HTMLElement {
  const bar = tabBar(TABS, tab, id => { tab = id; ctx.refresh() })
  if (tab === 'archive') return tabbed('records', bar, archivePane(ctx))
  return tabbed('records', bar, ...(tab === 'stats' ? statsPane(ctx) : tab === 'ratings' ? ratingsPane(ctx) : historyPane(ctx)).map(n => n && (tab === 'stats' ? n : h('div', { className: 'narrow' }, n))))
}

function statsPane({ world }: Ctx): (HTMLElement | null)[] {
  const w = world!, me = w.players[w.me.playerId]
  const { head: names, tips, season, career, post, titles, intl, afl } = recordTables(w) // 세이버매트릭스·WAR은 분석 화면(종합 성적)에서 본다
  // 표마다 새 노드가 필요하다
  const head = () => names.map(n => h('abbr', { 'data-tip': tips[n], tabIndex: 0 }, n))
  return [
    h('h3', {}, '시즌 기록'),
    season.length ? table(['연도', '소속', '레벨', ...head()], season) : h('p', {}, '아직 출전 기록이 없습니다.'),
    w.me.rehabStat ? h('p', {}, `올 시즌 재활 경기 ${w.me.rehabStat.g}경기(시즌 기록에는 넣지 않습니다): ${me.position === 'P' ? formatPitchLine(w.me.rehabStat.pitch) : formatBatLine(w.me.rehabStat.bat)}`) : null,
    post.length || titles.length ? h('h3', {}, '포스트시즌') : null,
    titles.length ? h('p', {}, titles.join(' · ')) : null,
    post.length ? table(['연도', '소속', '레벨', ...head()], post) : null,
    afl.length ? h('h3', {}, '애리조나 가을 리그') : null,
    afl.length ? table(['연도', '팀', '성적', ...head()], afl) : null,
    intl.length ? h('h3', {}, '국제전') : null,
    intl.length ? table(['연도', '대회', '나라', '성적', ...head()], intl) : null,
    h('h3', {}, '통산'),
    career.length ? table(['레벨', ...head()], career) : h('p', {}, '아직 출전 기록이 없습니다.'),
    season.some(r => r[2] === '-') ? h('p', { className: 'note' }, '레벨이 -인 줄은 구단별로 나눠 적기 전의 기록이라 승·패·세이브 등이 없습니다.') : null,
  ]
}

/** 부호를 붙인 소수 */
const signed = (x: number, digits: number) => `${x > 0 ? '+' : ''}${x.toFixed(digits)}`

/** 능력치 육각 차트: 지금(채움)·지난 시즌(점선)·입단 때(점점이). 꼭짓점 아래에 지난 시즌 대비와 다음 1점까지의 진행 */
function ratingRadar(w: World): HTMLElement {
  const rows = ratingRows(w), keys = Object.keys(myRatings(w)) as Rating[]
  const last = w.me.seasons.at(-1)?.ratings, start = w.me.startRatings
  const overlays = [
    ...(last ? [{ name: '지난 시즌', values: keys.map(k => last[k] ?? 0), dash: '5 3', color: '#667085' }] : []),
    ...(start ? [{ name: '입단 때', values: keys.map(k => start[k] ?? 0), dash: '1 3', color: '#98a2b3' }] : []),
  ]
  return radarChart({ title: '내 능력치', overlays, axes: rows.map(([label, now, vsLast, , next]) => ({ label, value: now, sub: [vsLast === '-' ? '' : `지난 ${vsLast}`, next === '-' ? '' : next].filter(Boolean).join(' · ') || undefined })) })
}

/** 숙련도 등급과 다음 등급까지의 진행 */
const gradeCell = (v: number) => h('span', { className: 'grade' }, gradeName(v), h('progress', { max: 1, value: gradeProgress(v), 'aria-label': '다음 등급까지' }))

function ratingsPane({ world }: Ctx): HTMLElement[] {
  const w = world!, form = formLevel(w)
  const spots = Object.entries(w.players[w.me.playerId].posSkill ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  return [
    h('h3', {}, '능력치'), ratingRadar(w),
    ...(spots.length ? [h('h3', {}, '포지션 숙련도'), table(['포지션', '숙련도'], spots.map(([k, v]) => [POSITION_KO[k as FieldPosition], gradeCell(v)]))] : []),
    ...(w.players[w.me.playerId].position === 'P' ? [h('h3', {}, '구종'), h('p', {}, `투구폼: ${ARM_KO[armSlotOf(w.players[w.me.playerId])]} — ${ARM_DESC[armSlotOf(w.players[w.me.playerId])]}`), table(['구종', '계열', '숙련도', '투구', '피안타율', '헛스윙률', '구종가치', '100구당'], Object.entries(repertoireOf(w.players[w.me.playerId])).sort((a, b) => b[1] - a[1]).map(([t, v]) => {
      const l = pitchLine(w.me.pitchStat?.[t as PitchType] ?? emptyPitchStat())
      return [PITCH_INFO[t as PitchType].nameKo + ((w.me.learning ?? []).includes(t as PitchType) ? ' (익히는 중)' : ''), FAMILY_KO[PITCH_INFO[t as PitchType].family], gradeCell(v), l.n, l.avg === null ? '-' : l.avg.toFixed(3).slice(1), l.whiff === null ? '-' : `${Math.round(l.whiff * 100)}%`,
        l.rv === null || !l.n ? '-' : signed(l.rv, 1), l.rv100 === null ? '-' : signed(l.rv100, 2)]
    })), h('p', { className: 'note' }, '구종가치: 그 구종으로 막아 낸 점수(볼카운트와 타석 결과의 득점 가치 합, +가 좋음). 100구당은 던진 공 100개마다의 값입니다.')] : []),
    h('h3', {}, '선수 특징'), table(['항목', '내용'], [
      ['자신감', h('span', { className: `form-chip ${form.tone}` }, form.label)],
      ['부담감', h('span', { className: `form-chip ${pressLevel(w.status[w.me.playerId].press).tone}` }, pressLevel(w.status[w.me.playerId].press).label)],
      ...roleChips(shownRole(w) ?? {}).map(c => [c.title, h('span', { className: `form-chip ${c.tone}` }, c.label)]),
    ]),
  ]
}

function historyPane({ world }: Ctx): HTMLElement[] {
  const w = world!, me = w.me
  // 같은 일을 두 번 적은 소식은 한 줄로, 연도는 바뀔 때만 적는다
  const log = [...new Map(careerLog(w).map(n => { const [, year, date] = /^(\d+)년 (.*)$/.exec(newsWhen(n))!; return [`${year} ${date} ${n.text}`, [year, date, headOf(n.text)]] })).values()]
  return [
    h('h3', {}, '약력'), log.length ? table(['연도', '날짜', '내용'], log.map(([year, date, text], i) => [year === log[i - 1]?.[0] ? '' : year, date, text])) : h('p', {}, '아직 적을 일이 없습니다.'),
    h('h3', {}, '계약'), table(['항목', '내용'], [
      ['현재 계약', isFreeAgent(w) ? 'FA' : contractLine(w, me.playerId)],
      ['입단', formatEntry(me.entry)],
    ]),
    h('h3', {}, '수상'), me.awards.length ? table(['연도', '상'], me.awards.map(a => { const m = /^(\d{4})년? (.*)$/.exec(a); return m ? [m[1], m[2]] : ['', a] })) : h('p', {}, '아직 수상 기록이 없습니다.'),
    h('h3', {}, '부상 이력'), me.injuries?.length ? table(['날짜', '부상', '결장', '부상자 명단'], injuryRows(w)) : h('p', {}, '아직 부상 기록이 없습니다.'),
  ]
}

/** 시즌을 골라 은퇴·방출 선수까지 이름으로 찾는다. 검색과 쪽 넘김은 선택한 해 안에서 처리한다. */
function archivePane(ctx: Ctx): HTMLElement {
  const w = ctx.world!, root = h('div', {}, '기록을 읽고 있습니다.'), body = h('div', {})
  let selected = 0
  const error = () => body.replaceChildren('해당 시즌을 읽지 못했습니다.')
  const load = async (year: number) => {
    selected = year
    body.replaceChildren('기록을 읽고 있습니다.')
    const a = await archiveAt(ctx.store, w, year)
    if (selected !== year) return
    const ids = Object.keys(a.lines).sort((x, y) => a.players[x].name.localeCompare(a.players[y].name))
    const result = h('div', {})
    const search = (q: string) => {
      const rows = ids.filter(id => a.players[id].name.toLowerCase().includes(q.trim().toLowerCase())).flatMap(id => {
        const p = a.players[id]
        return a.lines[id].filter(r => r.stat.g).map(({ level, stat }) => [
          h('button', { className: 'link', onclick: () => showPlayer(w, id, ctx.store) }, p.name),
          p.position, p.age, level, stat.g, keyStats(stat, p.position === 'P').join(' · ')])
      })
      result.replaceChildren(rows.length ? pagedTable('archive', ['선수', '포지션', '나이', '레벨', '경기', '주요 성적'], rows) : '일치하는 기록이 없습니다.')
    }
    body.replaceChildren(h('input', { type: 'search', placeholder: '선수 이름', 'aria-label': '선수 이름', oninput: (e: Event) => search((e.target as HTMLInputElement).value) }), result)
    search('')
  }
  void archiveYears(ctx.store, w).then(years => {
    if (!years.length) return root.replaceChildren('보관된 시즌이 없습니다.')
    root.replaceChildren(dropdown('시즌', years.map(y => ({ value: String(y), label: y + '년' })), String(years[0]), v => { void load(+v).catch(error) }), body)
    return load(years[0])
  }).catch(() => { root.replaceChildren('보관소를 읽지 못했습니다.') })
  return root
}

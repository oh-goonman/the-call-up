import { careerLog, contractLine, formatBatLine, formatEntry, formatPitchLine, formLevel, injuryRows, newsWhen, ratingRows, roleChips } from '../format'
import { isFreeAgent } from '../../career/my-contract'
import { POSITION_KO } from '../../career/rules'
import { shownRole } from '../../career/role'
import { recordTables } from '../records'
import { tabBar, tabbed } from '../shell'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { pressLevel } from '../../career/pressure'
import { emptyPitchStat, pitchLine } from '../../career/pitch-stat'
import { FAMILY_KO, PITCH_INFO, repertoireOf, type PitchType } from '../../sim/repertoire'

// 화면을 다시 그려도 고른 탭과 펼친 상태가 남는다
let showAdvanced = false
let tab: 'stats' | 'ratings' | 'history' = 'stats'
const TABS = [['stats', '기록'], ['ratings', '능력치'], ['history', '이력']] as const

export function renderRecords(ctx: Ctx): HTMLElement {
  const bar = tabBar(TABS, tab, id => { tab = id; ctx.refresh() })
  return tabbed('records', bar, ...(tab === 'stats' ? statsPane(ctx) : tab === 'ratings' ? ratingsPane(ctx) : historyPane(ctx)).map(n => n && (tab === 'stats' ? n : h('div', { className: 'narrow' }, n))))
}

/** 올 시즌 포지션별 수비 기록 줄: 기회, 아웃, 처리율, 실책, 기대 아웃(평균 수비력 기준), 기대 대비 아웃, 풋아웃, 보살 */
function fieldRows(w: NonNullable<Ctx['world']>): (string | number)[][] {
  const fld = w.stats[w.me.playerId]?.fld ?? {}
  return Object.entries(fld).filter(([, l]) => l.opp + l.po + l.a > 0).sort((a, b) => b[1].opp - a[1].opp).map(([pos, l]) => [
    POSITION_KO[pos as keyof typeof POSITION_KO] ?? pos, l.opp, l.out, l.opp ? `${Math.round((l.out / l.opp) * 100)}%` : '-', l.e, l.xo.toFixed(1), `${l.out - l.xo >= 0 ? '+' : ''}${(l.out - l.xo).toFixed(1)}`, l.po, l.a])
}

/** 올 시즌 주루 줄: 도루, 도루 실패, 성공률, 추가 진루 기회·성공·성공률, 진루하다 송구에 잡힌 수. 기록이 없으면 null */
function runRow(w: NonNullable<Ctx['world']>): (string | number)[] | null {
  const b = w.stats[w.me.playerId]?.bat
  if (!b || b.sb + b.cs + (b.xbo ?? 0) === 0) return null
  return [b.sb, b.cs, b.sb + b.cs ? `${Math.round((b.sb / (b.sb + b.cs)) * 100)}%` : '-', b.xbo ?? 0, b.xb ?? 0, b.xbo ? `${Math.round(((b.xb ?? 0) / b.xbo) * 100)}%` : '-', b.oob ?? 0]
}

function statsPane({ world }: Ctx): (HTMLElement | null)[] {
  const w = world!, me = w.players[w.me.playerId]
  const { head: names, tips, season, career, post, titles, intl, afl, advanced } = recordTables(w)
  // 표마다 새 노드가 필요하다
  const head = () => names.map(n => h('abbr', { 'data-tip': tips[n], tabIndex: 0 }, n))
  return [
    h('h3', {}, '시즌 기록'),
    season.length ? table(['연도', '소속', '레벨', ...head()], season) : h('p', {}, '아직 출전 기록이 없습니다.'),
    w.me.rehabStat ? h('p', {}, `올 시즌 재활 경기 ${w.me.rehabStat.g}경기(시즌 기록에는 넣지 않습니다): ${me.position === 'P' ? formatPitchLine(w.me.rehabStat.pitch) : formatBatLine(w.me.rehabStat.bat)}`) : null,
    advanced.rows.length ? h('details', { open: showAdvanced, ontoggle: (e: Event) => { showAdvanced = (e.target as HTMLDetailsElement).open } },
      h('summary', {}, '세부 지표'),
      table(['연도', '소속', '레벨', ...advanced.head.map(n => h('abbr', { 'data-tip': advanced.tips[n], tabIndex: 0 }, n))], advanced.rows)) : null,
    fieldRows(w).length ? h('h3', {}, '수비 세부(올 시즌)') : null,
    fieldRows(w).length ? table(['포지션', '기회', '아웃', '처리율', '실책', '기대 아웃', '기대 대비', '풋아웃', '보살'], fieldRows(w)) : null,
    runRow(w) ? h('h3', {}, '주루 세부(올 시즌)') : null,
    runRow(w) ? table(['도루', '도루 실패', '도루 성공률', '추가 진루 기회', '추가 진루', '추가 진루율', '진루사'], [runRow(w)!]) : null,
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

function ratingsPane({ world }: Ctx): HTMLElement[] {
  const w = world!, form = formLevel(w)
  return [
    h('h3', {}, '능력치'), table(['능력치', '값', '지난 시즌 대비', '입단 대비', '다음 1점'], ratingRows(w)),
    ...(w.players[w.me.playerId].position === 'P' ? [h('h3', {}, '구종'), table(['구종', '계열', '숙련도', '투구', '피안타율', '헛스윙률'], Object.entries(repertoireOf(w.players[w.me.playerId])).sort((a, b) => b[1] - a[1]).map(([t, v]) => {
      const l = pitchLine(w.me.pitchStat?.[t as PitchType] ?? emptyPitchStat())
      return [PITCH_INFO[t as PitchType].nameKo + ((w.me.learning ?? []).includes(t as PitchType) ? ' (익히는 중)' : ''), FAMILY_KO[PITCH_INFO[t as PitchType].family], Math.floor(v), l.n, l.avg === null ? '-' : l.avg.toFixed(3).slice(1), l.whiff === null ? '-' : `${Math.round(l.whiff * 100)}%`]
    }))] : []),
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
  const log = [...new Map(careerLog(w).map(n => { const [, year, date] = /^(\d+)년 (.*)$/.exec(newsWhen(n))!; return [`${year} ${date} ${n.text}`, [year, date, n.text]] })).values()]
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

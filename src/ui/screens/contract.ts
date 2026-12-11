import { marketEstimate } from '../../career/agents'
import { acceptTalk, offerTerms } from '../../career/negotiation'
import { delegate, isFreeAgent, rejectTalk, requestExtension, signWith } from '../../career/my-contract'
import { CONTRACT_MAX_YEARS, MIN_SALARY_K } from '../../career/rules'
import type { Talk, World } from '../../career/world'
import { createNpcDecisions } from '../../npc/decisions'
import type { Ctx } from '../app'
import { h } from '../dom'
import { contractLine, formatSalary, talkRows, termsLine } from '../format'

/** 에이전트의 평가는 해마다 한 번만 묻는다(다시 그릴 때마다 LLM을 부르지 않게). 범위와 대사가 어긋나지 않게 함께 둔다. */
let view: { key: string; range: string; line: Promise<string> } | null = null
/** 요청 입력값: 안내 문구로 다시 그려도 남게 한다. */
const drafts: Record<string, { years: string; salary: string }> = {}

function agentView(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const key = `${w.seed}:${w.year}:${w.me.playerId}`
  if (view?.key !== key) {
    const est = marketEstimate(w)
    view = { key, range: `${formatSalary(est.lo)} ~ ${formatSalary(est.hi)}`, line: createNpcDecisions(w, ctx.router).agentView(est).then(r => r.line) }
  }
  const line = h('p', {}, '에이전트의 의견을 듣는 중…')
  view.line.then(t => { line.textContent = `에이전트: "${t}"` }, () => { line.textContent = ''; view = null })
  return h('div', {}, h('p', {}, `예상 시장 연봉: ${view.range}`), line)
}

const resultText = (w: World, teamId: string): string => {
  const talk = w.me.talks.find(t => t.teamId === teamId), state = talk?.state
  // 청문회도 상태는 agreed라서, 방금 sign이 남긴 소식으로 구분한다
  if (state === 'agreed' && talk?.kind === 'arbitration' && w.news.at(-1)?.text.includes('청문회')) return '청문회에서 연봉이 정해졌습니다.'
  return state === 'agreed' ? '계약이 확정됐습니다.' : state === 'final' ? '합의했습니다. 수락해야 계약이 확정됩니다.' : state === 'failed' ? '협상이 결렬됐습니다.' : '구단이 역제안했습니다.'
}

/** 상태를 바꾸는 동작: 자동 저장까지 하고(ctx.run) 결과 문구를 보여 준다. */
async function act(ctx: Ctx, fn: () => string | Promise<string>): Promise<void> {
  let msg = ''
  await ctx.run(async () => { msg = await fn() })
  if (msg) ctx.say(msg)
}

function talkPanel(ctx: Ctx, talk: Talk, row: ReturnType<typeof talkRows>[number]): HTMLElement {
  const w = ctx.world!, id = talk.teamId, busy = ctx.ui.busy
  const button = (label: string, onclick: () => void) => h('button', { disabled: busy, onclick }, label)
  const accept = () => act(ctx, () => { if (talk.kind === 'fa') signWith(w, id); else acceptTalk(w, id); return '계약이 확정됐습니다.' })
  const reject = () => act(ctx, () => { rejectTalk(w, id); return talk.kind === 'arbitration' ? '청문회에서 연봉이 정해졌습니다.' : '제안을 거절했습니다.' })

  const d = (drafts[`${w.seed}:${w.year}:${id}:${talk.kind}:${talk.round}:${talk.terms.salaryK}:${talk.terms.years}`] ??= { years: String(talk.terms.years), salary: (talk.terms.salaryK / 1000).toFixed(2) })
  const maxYears = talk.kind === 'arbitration' ? 1 : CONTRACT_MAX_YEARS
  const years = h('select', { value: d.years, 'aria-label': '계약 연수', onchange: (e: Event) => { d.years = (e.target as HTMLSelectElement).value } },
    ...Array.from({ length: maxYears }, (_, n) => h('option', { value: String(n + 1) }, `${n + 1}년`)))
  const salary = h('input', { type: 'number', step: '0.1', min: '0', value: d.salary, 'aria-label': '요구 연봉(M$)', oninput: (e: Event) => { d.salary = (e.target as HTMLInputElement).value } })
  const request = () => {
    const salaryK = Math.round(Number(d.salary) * 1000)
    if (!d.salary.trim() || !Number.isFinite(salaryK)) return ctx.say('연봉을 숫자(M$)로 입력하세요')
    if (salaryK < MIN_SALARY_K) return ctx.say(`연봉은 ${MIN_SALARY_K / 1000}M$ 이상이어야 합니다`)
    if (!(Number(d.years) >= 1 && Number(d.years) <= maxYears)) return ctx.say(`계약 연수는 1~${maxYears}년이어야 합니다`)
    void act(ctx, async () => { await offerTerms(w, id, { salaryK, years: Number(d.years) }, createNpcDecisions(w, ctx.router)); return resultText(w, id) })
  }

  return h('section', { className: 'offer' },
    h('h4', {}, `${row.team} · ${row.kind}`),
    h('p', {}, `구단 제시: ${row.terms} · ${row.state}`, talk.state === 'open' || talk.state === 'final' ? ` · ${row.deadline}` : ''),
    talk.history.length ? h('ul', {}, ...talk.history.map(x => h('li', {}, `${x.by === 'me' ? '나' : '구단'}: ${termsLine(x.terms)}${x.line ? ` "${x.line}"` : ''}`))) : null,
    talk.state === 'open' ? h('div', { className: 'row' }, years, ' 연 ', salary, ' M$ ',
      button('요청', request),
      button('위임', () => act(ctx, async () => { await delegate(w, id, createNpcDecisions(w, ctx.router)); return resultText(w, id) }))) : null,
    talk.state === 'open' || talk.state === 'final' ? h('div', { className: 'row' }, button('수락', accept), button('거절', reject)) : null)
}

export function renderContract(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.me
  const rows = talkRows(w)
  return h('main', {},
    h('h2', {}, '계약'),
    h('p', {}, isFreeAgent(w) ? '현재 계약: FA (새 계약이 필요합니다)' : `현재 계약: ${contractLine(w, me.playerId)}`),
    h('p', {}, `누적 수입(수수료 제외): ${formatSalary(me.earningsK)}`),
    h('p', {}, `에이전트: ${me.agent.name} (수수료 ${me.agent.feePct}%)`),
    me.retired ? null : agentView(ctx),
    !me.retired && w.phase === 'season' ? h('button', { disabled: ctx.ui.busy, onclick: () => act(ctx, () => { const r = requestExtension(w); return r.ok ? '구단이 연장 협상에 응했습니다.' : r.reason ?? '요청할 수 없습니다' }) }, '연장 요청') : null,
    h('h3', {}, '협상'),
    rows.length ? h('p', { className: 'note' }, '마감 주차가 지나면 서명하지 않은 제안은 합의한 것까지 사라집니다. 연봉 조정은 대신 청문회에서 정해집니다. 마지막 주의 FA 제안은 서명하지 않고 넘기면 연봉이 가장 높은 곳과 계약합니다.') : h('p', {}, '진행 중인 협상이 없습니다.'),
    ...me.talks.map((t, n) => talkPanel(ctx, t, rows[n])))
}

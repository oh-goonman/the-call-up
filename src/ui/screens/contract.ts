import { agentCandidates, marketEstimate } from '../../career/agents'
import { changeAgent } from '../../career/career'
import { respondChoice } from '../../career/choices'
import { clauseError } from '../../career/clauses'
import { acceptTalk, offerTerms } from '../../career/negotiation'
import { delegate, isFreeAgent, rejectTalk, requestExtension, signWith } from '../../career/my-contract'
import { CONTRACT_MAX_YEARS, DEFER_MAX_PCT, MIN_SALARY_K } from '../../career/rules'
import type { Talk, World } from '../../career/world'
import { createNpcDecisions } from '../../npc/decisions'
import type { Ctx } from '../app'
import { h } from '../dom'
import { clauseDraft, contractLine, draftTerms, formatSalary, hasTarget, INCENTIVE_KO, OPTION_KO, talkRows, termsLine, type ClauseDraft } from '../format'

/** 에이전트의 평가는 해마다 한 번만 묻는다(다시 그릴 때마다 LLM을 부르지 않게). 범위와 대사가 어긋나지 않게 함께 둔다. */
let view: { key: string; range: string; line: Promise<string> } | null = null
/** 요청 입력값: 안내 문구로 다시 그려도 남게 한다. */
const drafts: Record<string, { years: string; salary: string; open: boolean; clauses: ClauseDraft }> = {}

function agentView(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const key = `${w.seed}:${w.year}:${w.me.playerId}:${w.me.agent.name}`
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

/** 조항 입력. 값은 d에 바로 담아 다시 그려도 남는다. */
function clauseInputs(d: { open: boolean; clauses: ClauseDraft }): HTMLElement {
  const c = d.clauses
  const value = (e: Event) => (e.target as HTMLInputElement).value
  const num = (key: 'bonus' | 'defer' | 'incTarget' | 'incBonus', label: string, step: string, props: Record<string, unknown> = {}) =>
    h('input', { type: 'number', min: '0', step, value: c[key], 'aria-label': label, oninput: (e: Event) => { c[key] = value(e) }, ...props })
  const sel = (key: 'option' | 'optOut' | 'incKind', label: string, opts: [string, string][], on: (v: string) => void = () => {}) =>
    h('select', { value: c[key], 'aria-label': label, onchange: (e: Event) => { c[key] = value(e); on(c[key]) } }, ...opts.map(([k, t]) => h('option', { value: k }, t)))
  const check = (key: 'noTrade' | 'noDemotion', label: string) =>
    h('label', {}, h('input', { type: 'checkbox', checked: c[key], 'aria-label': label, onchange: (e: Event) => { c[key] = (e.target as HTMLInputElement).checked } }), ` ${label}`)
  const target = num('incTarget', '인센티브 목표', '1', { disabled: !hasTarget(c.incKind) })
  const row = (...children: (Node | string)[]) => h('div', { className: 'row' }, ...children)
  return h('details', { open: d.open, ontoggle: (e: Event) => { d.open = (e.target as HTMLDetailsElement).open } },
    h('summary', {}, '조항'),
    row('계약금 ', num('bonus', '계약금(M$)', '0.1'), ' M$'),
    row('유예 ', num('defer', '연봉 유예(%)', '1', { max: String(DEFER_MAX_PCT * 100) }), ' %'),
    row('옵션 ', sel('option', '옵션 종류', [['', '없음'], ...Object.entries(OPTION_KO)]), ' (옵션 연도 연봉은 요청 연봉)'),
    row('옵트아웃 ', sel('optOut', '옵트아웃 연차', [['0', '없음'], ...Array.from({ length: CONTRACT_MAX_YEARS - 1 }, (_, n): [string, string] => [String(n + 1), `${n + 1}년 뒤`])])),
    row(check('noTrade', '트레이드 거부권'), check('noDemotion', '강등 거부')),
    row('인센티브 ', sel('incKind', '인센티브 종류', [['', '없음'], ...Object.entries(INCENTIVE_KO)], v => { (target as HTMLInputElement).disabled = !hasTarget(v) }),
      ' 목표 ', target, ' 금액 ', num('incBonus', '인센티브 금액(M$)', '0.1'), ' M$'))
}

const CHOICE_TEXT = {
  option: '거절하면 계약이 만료됩니다(서비스 연차에 따라 FA, 연봉 조정, 재계약). 답하지 않고 넘기면 옵션 연봉이 시장 가치 이상일 때만 행사합니다.',
  optout: '행사하면 남은 계약을 버리고 FA가 됩니다. 답하지 않고 넘기면 계약을 유지합니다.',
  outright: '행사(아웃라이트 거부)하면 남은 계약이 사라집니다. FA가 되며, 어느 구단도 제안하지 않으면 은퇴합니다. 답하지 않으면 마이너에 남습니다.',
  minorOptout: '행사(옵트아웃)하면 남은 계약이 사라집니다. FA가 되며, 어느 구단도 제안하지 않으면 은퇴합니다. 답하지 않으면 계약을 유지합니다.',
  minorFA: '행사(FA 선언)하면 FA가 되며, 어느 구단도 제안하지 않으면 은퇴합니다. 답하지 않으면 팀에 남습니다.',
  qo: '수락하면 1년 계약으로 남습니다. 거절하면 FA로 남고, 다른 팀과 계약하면 원소속팀이 보상 지명권을 받습니다.',
}

function choicePanel(ctx: Ctx): HTMLElement | null {
  const w = ctx.world!, choice = w.me.choice
  if (!choice) return null
  const option = w.status[w.me.playerId].contract?.option
  const title = choice.kind === 'option' && option ? `${OPTION_KO[option.by]}: 연봉 ${formatSalary(option.salaryK)}에 1년`
    : choice.kind === 'qo' ? `퀄리파잉 오퍼: 연봉 ${formatSalary(w.qoK)}에 1년`
    : { option: '옵션', optout: '옵트아웃', outright: '아웃라이트 거부', minorOptout: '마이너 계약 옵트아웃', minorFA: '마이너 FA' }[choice.kind]
  const yesLabel = choice.kind === 'qo' ? '수락' : '행사'
  const answer = (yes: boolean) => act(ctx, () => { respondChoice(w, yes); return w.news.at(-1)!.text })
  return h('section', { className: 'offer' },
    h('h3', {}, title), h('p', {}, CHOICE_TEXT[choice.kind]),
    h('button', { className: 'secondary', disabled: ctx.ui.busy, onclick: () => answer(true) }, yesLabel),
    h('button', { disabled: ctx.ui.busy, onclick: () => answer(false) }, '거절'))
}

function agentSelect(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  const list = agentCandidates(w.seed)
  const select = h('select', { value: String(Math.max(0, list.findIndex(a => a.name === w.me.agent.name))), 'aria-label': '에이전트 선택' },
    ...list.map((a, n) => h('option', { value: String(n) }, `${a.name} (실력 ${Math.round(a.skill * 100)}, 수수료 ${a.feePct}%)`))) as HTMLSelectElement
  return h('div', { className: 'row' }, '에이전트 변경: ', select,
    h('button', { disabled: ctx.ui.busy, onclick: () => { const n = Number(select.value) as 0 | 1 | 2; void act(ctx, () => { const r = changeAgent(w, n); return r.ok ? '에이전트를 바꿨습니다.' : r.reason! }) } }, '바꾸기'))
}

function talkPanel(ctx: Ctx, talk: Talk, row: ReturnType<typeof talkRows>[number]): HTMLElement {
  const w = ctx.world!, id = talk.teamId, busy = ctx.ui.busy
  const button = (label: string, onclick: () => void, className?: string) => h('button', { className, disabled: busy, onclick }, label)
  const accept = () => act(ctx, () => { if (talk.kind === 'fa') signWith(w, id); else acceptTalk(w, id); return '계약이 확정됐습니다.' })
  const reject = () => act(ctx, () => { rejectTalk(w, id); return talk.kind === 'arbitration' ? '청문회에서 연봉이 정해졌습니다.' : '제안을 거절했습니다.' })

  const d = (drafts[`${w.seed}:${w.year}:${id}:${talk.kind}:${talk.round}:${talk.terms.salaryK}:${talk.terms.years}`] ??= { years: String(talk.terms.years), salary: (talk.terms.salaryK / 1000).toFixed(2), open: false, clauses: clauseDraft(talk.terms) })
  const maxYears = talk.kind === 'arbitration' ? 1 : CONTRACT_MAX_YEARS
  const years = h('select', { value: d.years, 'aria-label': '계약 연수', onchange: (e: Event) => { d.years = (e.target as HTMLSelectElement).value } },
    ...Array.from({ length: maxYears }, (_, n) => h('option', { value: String(n + 1) }, `${n + 1}년`)))
  const salary = h('input', { type: 'number', step: '0.1', min: '0', value: d.salary, 'aria-label': '요구 연봉(M$)', oninput: (e: Event) => { d.salary = (e.target as HTMLInputElement).value } })
  const request = () => {
    const salaryK = Math.round(Number(d.salary) * 1000)
    if (!d.salary.trim() || !Number.isFinite(salaryK)) return ctx.say('연봉을 숫자(M$)로 입력하세요')
    if (salaryK < MIN_SALARY_K) return ctx.say(`연봉은 ${MIN_SALARY_K / 1000}M$ 이상이어야 합니다`)
    if (!(Number(d.years) >= 1 && Number(d.years) <= maxYears)) return ctx.say(`계약 연수는 1~${maxYears}년이어야 합니다`)
    const demand = talk.kind === 'arbitration' ? { salaryK, years: Number(d.years) } : draftTerms(d.clauses, salaryK, Number(d.years))
    const bad = clauseError(demand)
    if (bad) return ctx.say(bad)
    void act(ctx, async () => { await offerTerms(w, id, demand, createNpcDecisions(w, ctx.router)); return resultText(w, id) })
  }

  return h('section', { className: 'offer' },
    h('h4', {}, `${row.team} · ${row.kind}`),
    h('p', {}, `구단 제시: ${row.terms} · ${row.state}`, talk.state === 'open' || talk.state === 'final' ? ` · ${row.deadline}` : ''),
    talk.history.length ? h('ul', {}, ...talk.history.map(x => h('li', {}, `${x.by === 'me' ? '나' : '구단'}: ${termsLine(x.terms)}${x.line ? ` "${x.line}"` : ''}`))) : null,
    talk.state === 'open' && talk.kind !== 'arbitration' ? clauseInputs(d) : null,
    talk.state === 'open' ? h('div', { className: 'row' }, years, ' 연 ', salary, ' M$ ',
      button('요청', request),
      button('위임', () => act(ctx, async () => { await delegate(w, id, createNpcDecisions(w, ctx.router)); return resultText(w, id) }))) : null,
    talk.state === 'open' || talk.state === 'final' ? h('div', { className: 'row' }, button('수락', accept, 'secondary'), button('거절', reject)) : null)
}

export function renderContract(ctx: Ctx): HTMLElement {
  const w = ctx.world!, me = w.me
  const rows = talkRows(w)
  return h('main', {},
    h('h2', {}, '계약'),
    h('div', { className: 'cols' }, h('div', {},
    h('p', {}, isFreeAgent(w) ? '현재 계약: FA (새 계약이 필요합니다)' : `현재 계약: ${contractLine(w, me.playerId)}`),
    h('p', {}, `누적 수입(수수료 제외): ${formatSalary(me.earningsK)}`),
    me.payments.length ? h('p', {}, `앞으로 받을 돈(계약금·유예분, 수수료 떼기 전): ${formatSalary(me.payments.reduce((n, p) => n + p.amountK, 0))}`) : null,
    h('p', {}, `에이전트: ${me.agent.name} (수수료 ${me.agent.feePct}%)`),
    !me.retired && w.phase === 'offseason' ? agentSelect(ctx) : null,
    me.retired ? null : agentView(ctx),
    !me.retired && w.phase === 'season' ? h('button', { disabled: ctx.ui.busy, onclick: () => act(ctx, () => { const r = requestExtension(w); return r.ok ? '구단이 연장 협상에 응했습니다.' : r.reason ?? '요청할 수 없습니다' }) }, '연장 요청') : null,
    ), h('div', {},
    choicePanel(ctx),
    h('h3', {}, '협상'),
    rows.length ? h('p', { className: 'note' }, '마감 주차가 지나면 서명하지 않은 제안은 합의한 것까지 사라집니다. 연봉 조정은 대신 청문회에서 정해집니다. 마지막 주의 FA 제안은 서명하지 않고 넘기면 연봉이 가장 높은 곳과 계약합니다.') : h('p', {}, '진행 중인 협상이 없습니다.'),
    ...me.talks.map((t, n) => talkPanel(ctx, t, rows[n])))))
}

import type { World } from '../../career/world'
import type { Ctx } from '../app'
import { h, table } from '../dom'
import { leagueEmblem, TEAM_COLOR } from '../emblem'
import { leagueById } from '../../data/leagues'
import { careerCard, endNotice, PATHS, pathName, scenes, type Card } from '../story'

const SCENE_MS = 3500
type Step = 'notice' | 'recap' | 'choose' | 'card'
let step: Step = 'notice', owner: World | null = null

/** 미국 생활이 끝난 뒤의 화면: 종료 알림 → 돌아보기 → 선택 → 커리어 한 장 */
export function renderEnd(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  if (owner !== w) { owner = w; step = w.me.path ? 'card' : 'notice' }
  const go = (next: Step) => { step = next; ctx.refresh() }
  const el = step === 'notice' ? h('main', { className: 'end dark' }, h('h1', {}, '미국에서의 야구가 끝났습니다'), h('p', {}, endNotice(w)),
    h('button', { className: 'main', onclick: () => go('recap') }, '커리어 돌아보기'))
    : step === 'recap' ? recap(w, () => go('choose'))
    : step === 'choose' ? choose(ctx)
    : sheet(ctx, () => { owner = null; ctx.go('start') })
  el.style.setProperty('--team', TEAM_COLOR[w.me.teamId])
  return el
}

function recap(w: World, done: () => void): HTMLElement {
  const all = scenes(w), stage = h('div', { className: 'stage', 'aria-live': 'polite' })
  const el = h('main', { className: 'end dark' }, stage, h('button', { onclick: () => { clearTimeout(timer); done() } }, '건너뛰기'))
  let timer: ReturnType<typeof setTimeout>
  const show = (i: number) => {
    const s = all[i]
    stage.replaceChildren(h('div', { className: 'k' }, s.title), h('div', { className: 'n' }, s.big), h('div', { className: 'd' },
      ...s.small.map(t => h('p', {}, t)),
      ...(s.clubs ?? []).map(c => {
        const bar = h('i', {}); bar.style.background = TEAM_COLOR[c.teamId]
        return h('div', { className: 'club' }, bar, h('span', {}, c.name), h('span', {}, c.years))
      })))
    // 화면이 다시 그려져 떨어져 나갔으면 멈춘다
    timer = setTimeout(() => { if (!el.isConnected) return; if (i + 1 < all.length) show(i + 1); else done() }, SCENE_MS)
  }
  show(0)
  return el
}

function choose(ctx: Ctx): HTMLElement {
  const w = ctx.world!
  let picked = ''
  const ok = h('button', { className: 'main', disabled: true, onclick: () => { step = 'card'; void ctx.run(async () => { w.me.path = picked }) } }, '이 길로 정하기') as HTMLButtonElement
  const options: HTMLElement[] = []
  const option = (id: string, name: string, note: string, mark?: HTMLElement) => {
    const b = h('button', { className: 'opt', 'aria-pressed': 'false', onclick: () => {
      picked = id; ok.disabled = false
      for (const o of options) o.setAttribute('aria-pressed', String(o === b))
    } }, mark ?? null, h('b', {}, name), h('span', {}, note))
    options.push(b)
    return b
  }
  const [[retire, plain], [abroad, leagues]] = PATHS
  return h('main', { className: 'end page' }, h('h1', {}, '이제 어떻게 할까요?'),
    h('h3', {}, retire), ...plain.map(p => option(...p)),
    h('h3', {}, abroad), h('div', { className: 'leagues' }, ...leagues.map(p => option(...p, leagueEmblem(p[0])))),
    h('div', { className: 'foot' }, ok))
}

function sheet(ctx: Ctx, leave: () => void): HTMLElement {
  const w = ctx.world!, c = careerCard(w), path = pathName(w.me.path ?? ''), league = leagueById(w.me.path ?? '')
  const clubs = table(c.clubs.head, c.clubs.rows.map(r => r.cells))
  clubs.querySelectorAll('tbody tr').forEach((tr, i) => {
    const bar = h('i', { className: 'bar' }); bar.style.background = TEAM_COLOR[c.clubs.rows[i].teamId]
    tr.firstElementChild!.prepend(bar)
  })
  const list = (rows: (string | number)[][]) => h('table', {}, h('tbody', {}, ...rows.map(r => h('tr', {}, ...r.map(x => h('td', {}, String(x)))))))
  return h('main', { className: 'end page sheet' },
    h('div', { className: 'head' }, h('h1', {}, c.name, h('small', {}, ` ${c.sub}`)), h('b', {}, league ? leagueEmblem(league.id) : null, path)),
    h('p', {}, c.span),
    h('h3', {}, c.totalTitle), c.total ? table(c.total.head, [c.total.row]) : h('p', {}, '출전 기록이 없습니다.'),
    c.clubs.rows.length ? h('h3', {}, '입었던 유니폼') : null, c.clubs.rows.length ? clubs : null,
    c.clubs.more ? h('p', { className: 'note' }, `그 밖에 ${c.clubs.more}개 구단`) : null,
    h('div', { className: 'cols' },
      h('div', {}, h('h3', {}, '수상 · 대표팀'), c.honors.length ? list(c.honors.map(x => [x])) : h('p', {}, '없습니다.')),
      h('div', {}, h('h3', {}, '걸어온 길'), list(c.road))),
    h('p', {}, `선수 생활로 번 돈 ${c.money}`),
    h('div', { className: 'foot' }, h('button', { onclick: () => saveImage(c, path, TEAM_COLOR[w.me.teamId], league && { mark: document.querySelector<HTMLElement>('.sheet .head :is(img.league, .emblem.league)'), color: league.color, short: league.short }) }, '이미지로 저장'),
      h('button', { className: 'main', onclick: leave }, '처음으로')))
}

/** 커리어 한 장을 캔버스에 다시 그려 PNG로 내려받는다(화면 캡처 라이브러리를 쓰지 않는다) */
function saveImage(c: Card, path: string, color: string, league?: { mark: HTMLElement | null; color: string; short: string } | null): void {
  const W = 800, PAD = 32, font = (px: number, weight = 400) => `${weight} ${px}px "Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif`
  const draws: ((g: CanvasRenderingContext2D) => void)[] = []
  let y = PAD
  const text = (s: string, x: number, at: number, px: number, weight = 400, ink = '#1b1f24', align: CanvasTextAlign = 'left', max?: number) =>
    draws.push(g => { g.font = font(px, weight); g.fillStyle = ink; g.textAlign = align; g.fillText(s, x, at, max) })
  const rule = (at: number, ink = '#dde1e6', height = 1) => draws.push(g => { g.fillStyle = ink; g.fillRect(PAD, at, W - PAD * 2, height) })
  const title = (s: string) => { y += 30; text(s, PAD, y, 13, 700, color); rule(y + 7, color); y += 8 }
  const row = (cells: (string | number)[], wide: number, ink = '#1b1f24', weight = 400) => {
    y += 22
    const each = (W - PAD * 2 - wide) / Math.max(1, cells.length - 1)
    cells.forEach((v, i) => i ? text(String(v), PAD + wide + each * i - 4, y, 13, weight, ink, 'right', each - 6) : text(String(v), PAD, y, 13, weight, ink, 'left', wide - 6))
    rule(y + 6)
    y += 6
  }

  rule(0, color, 8)
  y += 20; text(c.name, PAD, y, 26, 700); text(path, W - PAD, y, 18, 700, color, 'right')
  // 해외 리그 진로면 진로 글자 왼쪽에 리그 엠블럼: 화면에 뜬 로고를 그대로 그리고, 로고가 없으면 리그 색 약자 배지
  if (league) { const at = y; draws.push(g => {
    g.font = font(18, 700)
    const right = W - PAD - g.measureText(path).width - 8, size = 28, img = league.mark instanceof HTMLImageElement && league.mark.complete && league.mark.naturalWidth ? league.mark : null
    if (img) { const w = Math.min(size * 2, size * img.naturalWidth / img.naturalHeight); g.drawImage(img, right - w, at - 21, w, size) }
    else {
      g.fillStyle = league.color; g.beginPath(); g.arc(right - size / 2, at - 7, size / 2, 0, Math.PI * 2); g.fill()
      g.font = font(9, 700); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(league.short, right - size / 2, at - 4, size - 4)
    }
  }) }
  y += 22; text(`${c.sub} · ${c.span}`, PAD, y, 13, 400, '#5b6472')
  title(c.totalTitle)
  if (c.total) { const wide = (W - PAD * 2) / c.total.head.length; row(c.total.head, wide, '#5b6472'); row(c.total.row, wide, '#1b1f24', 700) }
  else { y += 22; text('출전 기록이 없습니다.', PAD, y, 13) }
  if (c.clubs.rows.length) {
    title('입었던 유니폼'); row(c.clubs.head, 200, '#5b6472')
    for (const r of c.clubs.rows) row(r.cells, 200)
    if (c.clubs.more) { y += 20; text(`그 밖에 ${c.clubs.more}개 구단`, PAD, y, 12, 400, '#5b6472') }
  }
  title('수상 · 대표팀')
  for (const h of c.honors.length ? c.honors : ['없습니다.']) { y += 22; text(h, PAD, y, 13) }
  title('걸어온 길')
  for (const [year, what] of c.road) { y += 22; text(String(year), PAD, y, 13); text(what, PAD + 60, y, 13) }
  y += 34; text(`선수 생활로 번 돈 ${c.money}`, PAD, y, 14, 700)

  const canvas = document.createElement('canvas')
  canvas.width = W * 2; canvas.height = (y + PAD) * 2
  const g = canvas.getContext('2d')!
  g.scale(2, 2); g.fillStyle = '#fff'; g.fillRect(0, 0, W, y + PAD)
  for (const draw of draws) draw(g)
  canvas.toBlob(blob => {
    if (!blob) return
    const url = URL.createObjectURL(blob), a = h('a', { href: url, download: `career-${c.name}.png` })
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }, 'image/png')
}

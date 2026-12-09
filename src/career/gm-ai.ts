import { TEAMS } from '../data/teams'
import { overall } from './overall'
import { exchangeMlbAaa, optionsLeft, serviceYears } from './roster'
import { CONSENT_SERVICE_YEARS, GM_DFA_MARGIN, GM_SWAP_MARGIN } from './rules'
import { dfa } from './waivers'
import { clubKey, type World } from './world'

const byId = (a: string, b: string): number => (a < b ? -1 : 1)

/** 모든 구단의 2주 점검: AAA에 확실히 더 나은 선수가 있으면 MLB 선수와 맞바꾸거나(강등 불가·옵션 0이면) DFA한다. 구단당 최대 2건. */
export function runGmCheck(world: World): { promoted: string[]; demoted: string[]; dfa: string[] } {
  const out = { promoted: [] as string[], demoted: [] as string[], dfa: [] as string[] }
  const wait = new Set(world.waivers.map(w => w.id)), ov = (id: string) => overall(world.players[id])
  const free = (id: string) => id !== world.me.playerId && !wait.has(id) && world.status[id].il === null
  for (const t of [...TEAMS].sort((a, b) => byId(a.id, b.id))) {
    const mlbClub = world.clubs[clubKey(t.id, 'MLB')], aaaClub = world.clubs[clubKey(t.id, 'AAA')]
    const isP = (id: string) => world.players[id].position === 'P'
    const bestAaa = (pred: (id: string) => boolean) => aaaClub.filter(id => free(id) && world.status[id].injury === null && pred(id))
      .reduce<string | null>((a, b) => (!a || ov(b) > ov(a) || (ov(b) === ov(a) && b < a) ? b : a), null)
    const lowP = mlbClub.filter(id => free(id) && isP(id)).reduce<string | null>((a, b) => (!a || ov(b) < ov(a) || (ov(b) === ov(a) && b < a) ? b : a), null)
    const targets = [...mlbClub.filter(id => free(id) && !isP(id)).sort(byId), ...(lowP ? [lowP] : [])]
    let n = 0
    for (const m of targets) {
      if (n >= 2) break
      const pos = world.players[m].position
      const c = bestAaa(id => (pos === 'P' ? isP(id) : world.players[id].position === pos))
      if (!c || ov(c) < ov(m) + GM_SWAP_MARGIN) continue
      const st = world.status[m]
      if (optionsLeft(st) > 0 && serviceYears(st) < CONSENT_SERVICE_YEARS) {
        exchangeMlbAaa(world, t.id, m, c); out.promoted.push(c); out.demoted.push(m)
      } else if (optionsLeft(st) === 0 && ov(c) >= ov(m) + GM_DFA_MARGIN) {
        out.promoted.push(dfa(world, t.id, m).replacement); out.dfa.push(m)
      } else continue
      n++
    }
  }
  return out
}

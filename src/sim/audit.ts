import type { BattingLine, GameResult, PitchingLine } from './game'

/** 한 팀의 출전 가능 선수 id: 타자(선발 라인업·벤치)와 투수(선발·불펜) */
export type AuditTeam = { batters: string[]; pitchers: string[] }
/** resume: 이어 치른 경기면 멈춘 이닝과 그때 점수. byPitch: 투구 단위 엔진(투구 수를 따진다) */
export type AuditOpts = { home: AuditTeam; away: AuditTeam; resume?: { inning: number; home: number; away: number }; byPitch?: boolean }

const sum = <T>(lines: T[], f: (l: T) => number) => lines.reduce((a, l) => a + f(l), 0)

/**
 * 한 경기 기록이 야구 규칙상 나올 수 있는지 본다. 어긋난 곳을 사람이 읽을 문장으로 돌려준다(없으면 빈 배열).
 * 개인 기록의 앞뒤(자책점 ≤ 실점, 안타 ≥ 장타 …), 두 팀 기록의 맞물림(투수 피안타 = 타자 안타 …),
 * 아웃 수와 이닝, 승·패·세이브, 그리고 3타자 규칙(아웃 없이 내려간 투수는 다쳤거나 끝내기를 맞은 경우뿐)을 따진다.
 */
export function auditGame(r: GameResult, o: AuditOpts): string[] {
  const out: string[] = [], bad = (id: string, what: string) => out.push(`${id}: ${what}`)
  const hurt = new Set(r.hurt ?? [])
  for (const [id, p] of Object.entries(r.pitching)) pitcherLine(id, p, o.byPitch ?? false, bad)
  for (const [id, b] of Object.entries(r.batting)) batterLine(id, b, bad)

  const start = o.resume?.inning ?? 0, played = r.innings - start // 이번에 치른 이닝
  const sides = [
    { name: 'home', bat: o.home, field: o.away, runs: r.homeRuns - (o.resume?.home ?? 0) },
    { name: 'away', bat: o.away, field: o.home, runs: r.awayRuns - (o.resume?.away ?? 0) },
  ] as const
  for (const s of sides) {
    const bats = s.bat.batters.flatMap(id => (r.batting[id] ? [r.batting[id]] : []))
    // 투수 기록은 처음 나온 순서로 쌓인다
    const order = Object.keys(r.pitching).filter(id => s.field.pitchers.includes(id))
    const arms = order.map(id => r.pitching[id])
    const pair = (label: string, a: number, b: number) => { if (a !== b) bad(s.name, `${label}: 투수 쪽 ${a}, 타자 쪽 ${b}`) }
    pair('안타', sum(arms, p => p.h), sum(bats, b => b.h))
    pair('홈런', sum(arms, p => p.hr), sum(bats, b => b.hr))
    pair('볼넷', sum(arms, p => p.bb), sum(bats, b => b.bb))
    pair('사구', sum(arms, p => p.hbp), sum(bats, b => b.hbp))
    pair('삼진', sum(arms, p => p.k), sum(bats, b => b.k))
    pair('타석', sum(arms, p => p.bf), sum(bats, b => b.pa))
    pair('실점과 팀 득점', sum(arms, p => p.r), s.runs)
    pair('득점과 팀 득점', sum(bats, b => b.r), s.runs)

    // 원정 공격은 매 이닝 끝까지 한다. 홈 공격은 끝 이닝을 건너뛰거나(앞서 있을 때) 끝내기로 중간에 끝날 수 있다
    const outs = sum(arms, p => p.outs)
    if (s.name === 'away' && outs !== 3 * played) bad(s.name, `수비 아웃 ${outs}, ${played}이닝이면 ${3 * played}`)
    if (s.name === 'home') {
      const ok = r.walkOff ? outs >= 3 * (played - 1) && outs < 3 * played : outs === 3 * played || outs === 3 * (played - 1)
      if (!ok) bad(s.name, `수비 아웃 ${outs}, ${played}이닝${r.walkOff ? '(끝내기)' : ''}`)
    }

    // 3타자 규칙: 투수는 3명을 상대하거나 이닝을 끝내야 내려간다. 이닝을 끝냈다면 아웃을 하나는 잡았다
    order.forEach((id, i) => {
      const p = r.pitching[id], last = i === order.length - 1
      if (p.outs > 0 || hurt.has(id)) return
      if (!last) { if (p.bf < 3) bad(id, `아웃 없이 ${p.bf}타자만 상대하고 교체(부상 아님)`) }
      else if (!(r.walkOff && s.name === 'home')) bad(id, `아웃 없이 경기 종료(${p.bf}타자 상대, 끝내기 아님)`)
    })
    // 완투는 혼자 던진 투수만
    for (const id of order) if (r.pitching[id].cg && order.length > 1) bad(id, '여럿이 던졌는데 완투')
  }

  // 승·패·세이브: 이어 치른 경기는 앞부분의 투수가 승패를 가져갈 수 있어 개수는 보지 않는다
  if (r.halted !== 'suspended' && r.homeRuns !== r.awayRuns) {
    const won = r.homeRuns > r.awayRuns ? o.home : o.away, lost = won === o.home ? o.away : o.home
    const lines = Object.entries(r.pitching)
    const of = (k: 'w' | 'l' | 'sv') => lines.filter(([, p]) => p[k]).map(([id]) => id)
    if (!o.resume) {
      if (of('w').length !== 1 || !won.pitchers.includes(of('w')[0])) bad('game', `승리 투수 ${of('w').join(',') || '없음'}`)
      if (of('l').length !== 1 || !lost.pitchers.includes(of('l')[0])) bad('game', `패전 투수 ${of('l').join(',') || '없음'}`)
    }
    if (of('sv').length > 1 || of('sv').some(id => !won.pitchers.includes(id) || r.pitching[id].w)) bad('game', `세이브 ${of('sv').join(',')}`)
  }
  return out
}

function pitcherLine(id: string, p: PitchingLine, byPitch: boolean, bad: (id: string, what: string) => void): void {
  const ur = p.ur ?? 0
  if (ur < 0 || ur > p.r) bad(id, `비자책 ${ur}, 실점 ${p.r}`)
  if (p.hr > p.h) bad(id, `피홈런 ${p.hr} > 피안타 ${p.h}`)
  if (p.h + p.bb + p.hbp + p.k > p.bf) bad(id, `피안타+볼넷+사구+삼진 ${p.h + p.bb + p.hbp + p.k} > 상대 타자 ${p.bf}`)
  if (p.r - ur > p.bf) bad(id, `자책점 ${p.r - ur} > 상대 타자 ${p.bf}`) // 자책점은 내가 내보낸 주자만 진다(연장 자동 주자는 비자책)
  if ((p.irs ?? 0) > (p.ir ?? 0)) bad(id, `승계 주자 득점 ${p.irs} > 승계 주자 ${p.ir}`)
  if ((p.lrs ?? 0) > (p.lr ?? 0)) bad(id, `남긴 주자 득점 ${p.lrs} > 남긴 주자 ${p.lr}`)
  if (byPitch && p.pitches < 3 * p.k) bad(id, `투구 수 ${p.pitches} < 삼진 ${p.k} × 3`)
  if (p.w && p.l) bad(id, '승리와 패전을 함께')
  if (p.sv && p.hld) bad(id, '세이브와 홀드를 함께')
  if (p.sho && !p.cg) bad(id, '완투 없이 완봉')
}

function batterLine(id: string, b: BattingLine, bad: (id: string, what: string) => void): void {
  if (b.ab + b.bb + b.hbp + b.sh + b.sf !== b.pa) bad(id, `타수+볼넷+사구+희생 ${b.ab + b.bb + b.hbp + b.sh + b.sf} ≠ 타석 ${b.pa}`)
  if (b.d + b.t + b.hr > b.h) bad(id, `장타 ${b.d + b.t + b.hr} > 안타 ${b.h}`)
  if (b.h + b.k > b.ab) bad(id, `안타+삼진 ${b.h + b.k} > 타수 ${b.ab}`)
  if (b.hr > b.r) bad(id, `홈런 ${b.hr} > 득점 ${b.r}`)
  if (b.hr > b.rbi) bad(id, `홈런 ${b.hr} > 타점 ${b.rbi}`)
  if ((b.ibb ?? 0) > b.bb) bad(id, `고의4구 ${b.ibb} > 볼넷 ${b.bb}`)
  if ((b.sb3 ?? 0) > b.sb) bad(id, `3루 도루 ${b.sb3} > 도루 ${b.sb}`)
  if ((b.rh ?? 0) > (b.rab ?? 0) || (b.rab ?? 0) > b.ab) bad(id, `득점권 ${b.rh}/${b.rab}, 타수 ${b.ab}`)
  if ((b.lh ?? 0) > (b.lab ?? 0) || (b.lab ?? 0) > b.ab) bad(id, `좌투 상대 ${b.lh}/${b.lab}, 타수 ${b.ab}`)
  if ((b.gidp ?? 0) > b.ab) bad(id, `병살 ${b.gidp} > 타수 ${b.ab}`)
}

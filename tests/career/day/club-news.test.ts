import { expect, test } from 'vitest'
import { allStarPlayer, seriesWon, welcomeDraft, welcomePlayer } from '../../../src/career/club-news'
import { clubKey } from '../../../src/career/world'
import { newWorld } from '../../support/career'

const clubPosts = (w: ReturnType<typeof newWorld>) => w.news.filter(n => n.kind === 'club')

test('구단 기사: 내 선수 본인도 쓰고, 드래프트는 한 글에 모으며, 포스팅 영입은 40인 밖이어도 쓴다', () => {
  const w = newWorld(1), me = w.me.playerId
  const mates = w.clubs[clubKey(w.me.teamId, 'ROK')].filter(id => id !== me).slice(0, 3)
  const before = clubPosts(w).length
  allStarPlayer(w, me)
  expect(clubPosts(w).length).toBe(before + 1)
  welcomeDraft(w, [{ id: mates[0], pick: 40 }, { id: me, pick: 10 }, { id: mates[1], pick: 12 }])
  const draft = clubPosts(w).at(-1)!
  expect(clubPosts(w).length).toBe(before + 2)
  expect(draft.text).toContain(w.players[me].name)   // 세 신인을 한 글에, 내 선수도
  expect(Object.values(draft.refs ?? {}).sort()).toEqual([mates[0], mates[1]].sort())   // 링크는 남의 선수만
  expect(w.forty[w.me.teamId]).not.toContain(mates[2])
  welcomePlayer(w, mates[2], 'FA')       // 40인 밖 FA 영입은 쓰지 않는다
  expect(clubPosts(w).length).toBe(before + 2)
  welcomePlayer(w, mates[2], '포스팅')   // 포스팅 영입은 쓴다
  expect(clubPosts(w).length).toBe(before + 3)
  seriesWon(w, 'NYY', null)
  expect(clubPosts(w).at(-1)!.title).toContain('World Series Champions')
})

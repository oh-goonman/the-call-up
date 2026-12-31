import { isObj } from '../util'
import { callJson, type FetchLike, type LlmClient } from './types'

export function createOllama(o: { baseUrl: string; model: string; fetch: FetchLike }): LlmClient {
  const base = o.baseUrl.replace(/\/+$/, '')
  return (req, signal) => callJson(o.fetch, `${base}/api/chat`, {}, {
    // 추론은 끈다: 추론 모델은 기본으로 켜져 응답이 수십 초씩 걸리고 답을 내기 전에 길이 한도에 걸리기도 한다. 추론이 없는 모델도 false는 받는다.
    model: o.model, stream: false, think: false, format: req.schema, options: { temperature: 0.4 },
    messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.prompt }],
  }, j => (isObj(j) && isObj(j.message) ? j.message.content : undefined), signal)
}

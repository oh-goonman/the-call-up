import { isObj } from '../util'
import { callJson, type FetchLike, type LlmClient } from './types'

export function createOllama(o: { baseUrl: string; model: string; fetch: FetchLike }): LlmClient {
  const base = o.baseUrl.replace(/\/+$/, '')
  return (req, signal) => callJson(o.fetch, `${base}/api/chat`, {}, {
    // think는 보내지 않는다: 켜면 추론이 없는 모델(qwen2.5 등)이 400을 낸다. 추론 모델은 기본으로 켜진다. 최종 JSON은 message.content에서 읽는다.
    model: o.model, stream: false, format: req.schema, options: { temperature: 0.4 },
    messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.prompt }],
  }, j => (isObj(j) && isObj(j.message) ? j.message.content : undefined), signal)
}

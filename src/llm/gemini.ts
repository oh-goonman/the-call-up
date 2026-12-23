import { isObj } from '../util'
import { callJson, type FetchLike, type LlmClient } from './types'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

// 키는 URL이 아니라 헤더로만 보낸다(주소창·로그에 남지 않게).
export function createGemini(o: { apiKey: string; model: string; fetch: FetchLike }): LlmClient {
  return (req, signal) => callJson(o.fetch, `${ENDPOINT}/${encodeURIComponent(o.model)}:generateContent`, { 'x-goog-api-key': o.apiKey }, {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.schema, temperature: 0.4 },
  }, j => {
    if (!isObj(j) || !Array.isArray(j.candidates)) return undefined
    const c = j.candidates[0]
    const parts = isObj(c) && isObj(c.content) ? c.content.parts : undefined
    return Array.isArray(parts) && isObj(parts[0]) ? parts[0].text : undefined
  }, signal)
}

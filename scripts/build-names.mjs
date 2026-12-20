// CSV(CC0, sigpwned/popular-names-by-country-dataset) + 직접 쓴 보충 목록 → src/data/names.ts
import { readFileSync, writeFileSync } from 'node:fs'
import supplement from './names-supplement.mjs'

const BASE = 'https://raw.githubusercontent.com/sigpwned/popular-names-by-country-dataset/main/'
const FILES = { 'data-src/forenames.csv': 'common-forenames-by-country.csv', 'data-src/surnames.csv': 'common-surnames-by-country.csv' }
if (process.argv.includes('--download')) {
  for (const [dst, src] of Object.entries(FILES)) writeFileSync(dst, Buffer.from(await (await fetch(BASE + src)).arrayBuffer()))
}

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false
  for (const ch of text.replace(/^\uFEFF/, '')) {
    if (q) { if (ch === '"') q = false; else cur += ch } else if (ch === '"') q = true
    else if (ch === ',') { row.push(cur); cur = '' } else if (ch === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = '' } else cur += ch
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  const [head, ...body] = rows
  return body.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((k, i) => [k, r[i]])))
}
const CODE = { USA: 'US', DOM: 'DO', VEN: 'VE', CUB: 'CU', MEX: 'MX', PUR: 'PR', CAN: 'CA', PAN: 'PA', COL: 'CO', KOR: 'KR', JPN: 'JP', AUS: 'AU', BRA: 'BR', CZE: 'CZ', GBR: 'GB', ISR: 'IL', ITA: 'IT', NED: 'NL', NCA: 'NI', ESP: 'ES', CHN: 'CN' }
const CULTURE = n => (['KOR', 'JPN', 'BRA', 'CZE', 'ISR', 'ITA', 'NED', 'CHN'].includes(n) ? n : ['USA', 'CAN', 'AUS', 'GBR'].includes(n) ? 'en' : 'latin')
const clean = s => {
  s = (s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
  if (!s || s.length > 12 || /[^\p{L}'.\- ]/u.test(s) || /[가-힣]/u.test(s)) return null
  return s[0].toUpperCase() + s.slice(1)
}
const fore = parseCsv(readFileSync('data-src/forenames.csv', 'utf8')), sur = parseCsv(readFileSync('data-src/surnames.csv', 'utf8'))
const pick = (rows, code, male) => rows.filter(r => r.Country === code && (!male || r.Gender === 'M')).map(r => clean(r['Romanized Name'] || r['Localized Name'])).filter(Boolean)
const uniq = a => [...new Set(a)].sort((x, y) => x.localeCompare(y))

let out = `// 자동 생성: node scripts/build-names.mjs — 손으로 고치지 않는다\n// 출처: sigpwned/popular-names-by-country-dataset (CC0) + scripts/names-supplement.mjs\nimport type { Nationality } from './teams'\n\nexport const NAMES: Record<Nationality, { first: readonly string[]; last: readonly string[] }> = {\n`
for (const n of Object.keys(CODE)) {
  const base = supplement[CULTURE(n)], own = supplement[n] ?? { first: [], last: [] } // 나라 고유 목록은 문화권 공용 목록에 더한다
  const sup = { first: [...base.first, ...own.first], last: [...base.last, ...own.last] }
  const f = uniq([...pick(fore, CODE[n], true), ...sup.first.map(clean).filter(Boolean)])
  const l = uniq([...pick(sur, CODE[n], false), ...sup.last.map(clean).filter(Boolean)])
  if (f.length < 20 || l.length < 30) throw new Error(`${n}: 목록이 너무 작다 (${f.length}/${l.length})`)
  console.log(n, 'first', f.length, 'last', l.length)
  out += `  ${n}: {\n    first: ${JSON.stringify(f)},\n    last: ${JSON.stringify(l)},\n  },\n`
}
writeFileSync('src/data/names.ts', out + '}\n')

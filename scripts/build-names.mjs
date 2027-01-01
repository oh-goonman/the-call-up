// CSV(CC0) + 미국 인구조사 성씨(공공 저작물) + faker 성씨(MIT) + 직접 쓴 보충 목록 → src/data/names.ts
import { readFileSync, writeFileSync } from 'node:fs'
import supplement from './names-supplement.mjs'
import extra from './names-extra.mjs'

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
const CODE = { USA: 'US', DOM: 'DO', VEN: 'VE', CUB: 'CU', MEX: 'MX', PUR: 'PR', CAN: 'CA', PAN: 'PA', COL: 'CO', KOR: 'KR', JPN: 'JP', AUS: 'AU', BRA: 'BR', CZE: 'CZ', GBR: 'GB', ISR: 'IL', ITA: 'IT', NED: 'NL', NCA: 'NI', ESP: 'ES', CHN: 'CN', TPE: 'TW' }
const CULTURE = n => (['KOR', 'JPN', 'TPE', 'BRA', 'CZE', 'ISR', 'ITA', 'NED', 'CHN'].includes(n) ? n : ['USA', 'CAN', 'AUS', 'GBR'].includes(n) ? 'en' : 'latin')
const clean = s => {
  s = (s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ')
  if (!s || s.length > 12 || /[^\p{Script=Latin}'.\- ]/u.test(s)) return null
  return s[0].toUpperCase() + s.slice(1)
}
const fore = parseCsv(readFileSync('data-src/forenames.csv', 'utf8')), sur = parseCsv(readFileSync('data-src/surnames.csv', 'utf8'))
const pick = (rows, code, male) => rows.filter(r => r.Country === code && (!male || r.Gender === 'M')).map(r => clean(r['Romanized Name'] || r['Localized Name'])).filter(Boolean)
const uniq = a => [...new Set(a)].sort((x, y) => x.localeCompare(y))


const lines = f => readFileSync(`data-src/faker/${f}`, 'utf8').split(/\r?\n/).filter(Boolean)
const bare = s => s.normalize('NFD').replace(/\p{M}/gu, '')
const both = key => ({ first: [...(supplement[key]?.first ?? []), ...(extra[key]?.first ?? [])], last: [...(supplement[key]?.last ?? []), ...(extra[key]?.last ?? [])] })

// 인구조사 성은 대문자이고 악센트·아포스트로피·띄어쓰기가 없다
const SPELL = { DELACRUZ: 'De La Cruz', DELAROSA: 'De La Rosa', DELEON: 'De Leon', DELATORRE: 'De La Torre', DELOSSANTOS: 'De Los Santos', OBRIEN: "O'Brien", OCONNOR: "O'Connor", OCONNELL: "O'Connell", ODONNELL: "O'Donnell", ONEAL: "O'Neal", ONEIL: "O'Neil", ONEILL: "O'Neill", DEANDA: 'De Anda', DEJESUS: 'De Jesús', DELAGARZA: 'De La Garza', DELAPAZ: 'De La Paz', DELUNA: 'De Luna', DELRIO: 'Del Río', DELTORO: 'Del Toro', DELVALLE: 'Del Valle' }
const cap = s => s[0] + s.slice(1).toLowerCase()
const title = s => SPELL[s] ?? (s.startsWith('MC') && s.length > 3 ? 'Mc' + cap(s.slice(2)) : cap(s))
const census = parseCsv(readFileSync('data-src/us-surnames.csv', 'utf8')).map(r => ({ name: title(r.name), rank: +r.rank, hispanic: +r.pcthispanic }))
const accented = new Map([...lines('es-accented.txt'), ...both('latin').last, ...'Muñoz Núñez Peña Ibáñez Ordóñez Castañeda Zúñiga Patiño Cedeño Nuñez Íñiguez Manríquez Támez Valadéz Valdéz'.split(' ')].filter(n => n !== bare(n)).map(n => [bare(n), n]))
const SURNAMES = {
  USA: census.filter(r => r.rank <= 1500).map(r => r.name),
  AUS: census.filter(r => r.rank <= 1500 && r.hispanic < 50).map(r => r.name),
  latin: census.filter(r => r.hispanic >= 85).map(r => accented.get(r.name) ?? r.name),
  ITA: lines('it-surnames.txt'), CZE: lines('cs-surnames.txt'), NED: lines('nl-surnames.txt'),
}
SURNAMES.CAN = SURNAMES.USA
SURNAMES.GBR = SURNAMES.AUS
// 악센트만 다른 성은 악센트 있는 쪽 하나만 남긴다
const merge = a => [...new Map([...a].sort((x, y) => Number(x !== bare(x)) - Number(y !== bare(y))).map(n => [bare(n).toLowerCase(), n])).values()].filter(n => n !== 'Del')

let out = `// 자동 생성: node scripts/build-names.mjs — 손으로 고치지 않는다\n// 출처: sigpwned/popular-names-by-country-dataset (CC0), 2010 US Census surnames, faker (MIT, data-src/faker/LICENSE), scripts/names-*.mjs\nimport type { Nationality } from './teams'\n\nexport const NAMES: Record<Nationality, { first: readonly string[]; last: readonly string[] }> = {\n`
for (const n of Object.keys(CODE)) {
  const culture = CULTURE(n), base = both(culture), own = both(n) // 나라 고유 목록은 문화권 공용 목록에 더한다
  const sup = { first: [...base.first, ...own.first], last: [...base.last, ...own.last] }
  const csv = n !== 'TPE' // 대만 원본은 본토·광둥식 표기가 섞여 직접 쓴 목록만 쓴다
  const f = uniq([...(csv ? pick(fore, CODE[n], true) : []), ...sup.first.map(clean).filter(Boolean)])
  const more = [...(SURNAMES[n] ?? []), ...(culture === 'latin' ? SURNAMES.latin : [])]
  const l = uniq(merge([...(csv ? pick(sur, CODE[n], false) : []), ...[...sup.last, ...more].map(clean).filter(Boolean)]))
  if (f.length < 20 || l.length < 30) throw new Error(`${n}: 목록이 너무 작다 (${f.length}/${l.length})`)
  console.log(n, 'first', f.length, 'last', l.length)
  out += `  ${n}: {\n    first: ${JSON.stringify(f)},\n    last: ${JSON.stringify(l)},\n  },\n`
}
writeFileSync('src/data/names.ts', out + '}\n')

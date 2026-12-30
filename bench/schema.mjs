// Checks a benchmark report against schema.json. usage: node bench/schema.mjs FILE
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const schema = JSON.parse(readFileSync(new URL('schema.json', import.meta.url), 'utf8'))

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)

/// What each keyword of schema.json requires. It has no others, and an unknown one is an error.
const RULES = {
  type: (v, type) => (type === 'integer' ? Number.isSafeInteger(v) : typeOf(v) === type) || `is no ${type}`,
  const: (v, value) => v === value || `is not ${value}`,
  enum: (v, values) => values.includes(v) || `is none of ${values.join(', ')}`,
  pattern: (v, pattern) => typeof v !== 'string' || new RegExp(pattern).test(v) || `does not match ${pattern}`,
  minimum: (v, least) => typeof v !== 'number' || v >= least || `is less than ${least}`,
  minItems: (v, least) => !Array.isArray(v) || v.length >= least || `has less than ${least} entries`,
  required: (v, names) => typeOf(v) !== 'object' || names.every((n) => Object.hasOwn(v, n)) || `needs ${names.filter((n) => !Object.hasOwn(v, n)).join(', ')}`,
  additionalProperties: (v, _, s) => typeOf(v) !== 'object' || Object.keys(v).every((n) => Object.hasOwn(s.properties, n)) || 'has an unknown field',
}

function violations(value, s, at) {
  const found = []
  for (const [keyword, wanted] of Object.entries(s)) {
    if (['$schema', 'title', 'description'].includes(keyword)) continue
    if (keyword === 'properties') {
      if (typeOf(value) !== 'object') continue
      for (const [name, inner] of Object.entries(wanted)) if (Object.hasOwn(value, name)) found.push(...violations(value[name], inner, `${at}.${name}`))
    } else if (keyword === 'items') {
      if (Array.isArray(value)) value.forEach((v, i) => found.push(...violations(v, wanted, `${at}[${i}]`)))
    } else {
      const ok = RULES[keyword](value, wanted, s)
      if (ok !== true) found.push(`${at} ${ok}`)
    }
  }
  return found
}

/// The problems of a report. A schema cannot say that the quartiles are in order.
export function problems(report) {
  const found = violations(report, schema, 'report')
  if (found.length > 0) return found
  return report.results.filter((r) => !(r.q1 <= r.median && r.median <= r.q3)).map((r) => `${r.id} ${r.metric}: the quartiles are not in order`)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = problems(JSON.parse(readFileSync(process.argv[2], 'utf8')))
  for (const f of found) console.error(f)
  if (found.length > 0) process.exit(1)
  console.log('bench schema: ok')
}

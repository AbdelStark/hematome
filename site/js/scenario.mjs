// The scenarios of the demo page: their links, and the config of the worker for one. The rules are in
// docs/rfcs/RFC-0013-browser-build-and-demo.md#share-links.

// The bits of the mask, and the section of a manifest that each one leaves in.
export const capabilities = [
  { bit: 1, section: 'net', name: 'Network' },
  { bit: 2, section: 'fs', name: 'Files' },
  { bit: 4, section: 'clock', name: 'Clock' },
  { bit: 8, section: 'secret', name: 'Secrets' },
  { bit: 16, section: 'fuel', name: 'Reading the fuel' },
]
export const ALL = 31

const MAX_SEED = 2n ** 64n - 1n
const parameters = {
  scenario: [/^[a-z0-9-]{1,32}$/, String, (id, known) => known.includes(id)],
  caps: [/^(0|[1-9][0-9]?)$/, Number, (n) => n <= ALL],
  seed: [/^(0|[1-9][0-9]{0,19})$/, BigInt, (n) => n <= MAX_SEED],
}

// The seed of a text field or a link, or undefined.
export function parseSeed(text) {
  const [grammar, convert, valid] = parameters.seed
  return grammar.test(text) && valid(convert(text)) ? convert(text) : undefined
}

// The state in `search`, which is `?scenario=<id>&caps=<mask>&seed=<u64>`. Nothing is decoded or
// repaired. An error names the parameter.
export function parseLink(search, known) {
  const state = {}
  for (const part of search.replace(/^\?/, '').split('&')) {
    const at = part.indexOf('=')
    const name = at < 0 ? part : part.slice(0, at)
    if (!Object.hasOwn(parameters, name)) throw new Error(`The link has an unknown parameter: ${name.slice(0, 40) || 'an empty one'}.`)
    if (Object.hasOwn(state, name)) throw new Error(`The link has the parameter ${name} twice.`)
    const [grammar, convert, valid] = parameters[name]
    const text = at < 0 ? '' : part.slice(at + 1)
    if (!grammar.test(text) || !valid(convert(text), known)) throw new Error(`The link has a wrong value for the parameter ${name}.`)
    state[name] = convert(text)
  }
  for (const name of Object.keys(parameters)) if (!Object.hasOwn(state, name)) throw new Error(`The link lacks the parameter ${name}.`)
  return state
}

export const linkOf = ({ scenario, caps, seed }) => `?scenario=${scenario}&caps=${caps}&seed=${seed}`

const mask = (n) => BigInt.asUintN(64, n)
// SplitMix64.
function word(seed, n) {
  let z = mask(seed + (n + 1n) * 0x9e3779b97f4a7c15n)
  z = mask((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n)
  z = mask((z ^ (z >> 27n)) * 0x94d049bb133111ebn)
  return z ^ (z >> 31n)
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const secretOf = (seed, i) => Array.from({ length: 32 }, (_, k) => alphabet[Number(word(seed, BigInt(32 * i + k)) >> 58n)]).join('')

// The config of the worker for an escape case, whose files escapes/README.md describes. A capability
// that is switched off is not in the manifest. The seed makes the secrets that the module does not
// have. Unless it is 0, it also makes about one of ten calls that the policy allows fail.
export function configOf({ about, expect, canaries = [], files = [], replies = [], zero_memory, ...call }, manifest, caps, seed) {
  const secrets = canaries.map((text, i) => (text === 'fresh' ? secretOf(seed, i) : text))
  const fill = (text) => secrets.reduce((filled, secret, i) => filled.replaceAll(`{${i}}`, () => secret), text)
  const granted = { ...manifest }
  for (const { bit, section } of capabilities) if ((caps & bit) === 0) delete granted[section]
  let kept = granted.secret?.grants.map((_, i) => i) ?? []
  // A bearer token belongs to a host, so there is none without the network.
  if (granted.secret && !granted.net) {
    kept = kept.filter((i) => manifest.secret.grants[i].use !== 'bearer')
    granted.secret = { ...granted.secret, grants: kept.map((i) => manifest.secret.grants[i]) }
  }
  return {
    ...call,
    manifest: JSON.stringify(granted),
    secrets: kept.map((i) => secrets[i]),
    files: granted.fs ? files.map((f) => ({ ...f, contents: fill(f.contents) })) : [],
    replies: replies.map((r) => ({ ...r, headers: (r.headers ?? []).map((h) => ({ ...h, value: fill(h.value) })), body: fill(r.body) })),
    seed: String(seed),
    faults: seed === 0n ? 0 : 100,
  }
}

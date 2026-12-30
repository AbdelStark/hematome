// Fails if a WebAssembly module is larger than its limit after compression (metric P6 in
// docs/spec/08-performance-budget.md). usage: node tools/wasm-size.mjs FILE
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/// 110% of the baseline in section 08. A change that needs more sets a new baseline there and here.
export const LIMIT = 292961

/// Length of `gzip -9 -n`, the measure of RFC-0016.
export const size = (file) => execFileSync('gzip', ['-9', '-n', '-c', file], { maxBuffer: 1 << 28 }).length

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bytes = size(process.argv[2])
  const line = `${process.argv[2]}: ${bytes} bytes after gzip, ${(100 * bytes / LIMIT).toFixed(1)}% of the limit of ${LIMIT}`
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`)
  if (bytes > LIMIT) {
    console.error(`wasm-size: ${line}`)
    process.exit(1)
  }
  console.log(`wasm-size: ok, ${line}`)
}

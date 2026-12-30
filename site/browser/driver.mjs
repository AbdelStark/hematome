// A small client for WebDriver, which the drivers of Chrome and Firefox speak, and a server for the site.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

// Without smooth scrolling, a click finds its element where it is.
const browsers = {
  chrome: { driver: 'chromedriver', folder: 'CHROMEWEBDRIVER', options: { 'goog:chromeOptions': { args: ['--headless', '--window-size=1280,1000', '--force-prefers-reduced-motion'] } } },
  firefox: { driver: 'geckodriver', folder: 'GECKOWEBDRIVER', options: { 'moz:firefoxOptions': { args: ['-headless', '--width=1280', '--height=1000'], prefs: { 'ui.prefersReducedMotion': 1 } } } },
}
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf'
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.ico': 'image/x-icon' }

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))

/** Serves the folder `dist` like the published site. `requests` gets the path of each request. */
export async function serve(dist) {
  const requests = []
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname)
    requests.push(path)
    const file = join(dist, path.replace(/^\/hematome\//, '/').replace(/\/$/, '/index.html'))
    const found = path.startsWith('/hematome/') && !path.includes('..') && existsSync(file)
    response.writeHead(found ? 200 : 404, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    response.end(found ? readFileSync(file) : '')
  })
  const port = await listen(server)
  return { url: `http://127.0.0.1:${port}/hematome/`, requests, close: () => { server.closeAllConnections(); server.close() } }
}

/** Starts a browser without a window. `name` is `chrome` or `firefox`. */
export async function browser(name) {
  const { driver, folder, options } = browsers[name]
  const free = createServer()
  const port = await listen(free)
  await new Promise((resolve) => free.close(resolve))
  const child = spawn(process.env[folder] ? join(process.env[folder], driver) : driver, [`--port=${port}`], { stdio: ['ignore', 'ignore', 'inherit'] })
  const failed = new Promise((_, reject) => {
    child.once('error', reject)
    child.once('exit', (code) => reject(new Error(`${driver} ended with ${code}`)))
  })
  failed.catch(() => {})

  async function command(method, path, body) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, body: body && JSON.stringify(body), headers: { 'content-type': 'application/json' } })
    const { value } = await response.json()
    if (!response.ok) throw new Error(`${path}: ${value.error}: ${value.message}`)
    return value
  }
  async function ready() {
    for (let tries = 0; ; tries++) {
      try {
        if ((await command('GET', '/status')).ready) return
      } catch (error) {
        if (tries === 100) throw error
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  let session
  const close = async () => {
    if (session) await command('DELETE', session).catch(() => {})
    child.kill()
  }
  try {
    await Promise.race([ready(), failed])
    session = `/session/${(await command('POST', '/session', { capabilities: { alwaysMatch: options } })).sessionId}`
  } catch (error) {
    await close()
    throw error
  }

  /** Runs the body of a function in the page. It can use `arguments`, and return a promise. */
  const js = (script, ...args) => command('POST', `${session}/execute/sync`, { script, args })
  /** Waits until `script` returns something true, and gives it back. */
  async function until(script, ...args) {
    for (const end = Date.now() + 15_000; ;) {
      const value = await js(script, ...args)
      if (value) return value
      if (Date.now() > end) throw new Error(`this did not become true: ${script}`)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  const find = async (selector) => (await command('POST', `${session}/element`, { using: 'css selector', value: selector }))[ELEMENT]
  return {
    js, until, close,
    open: (url) => command('POST', `${session}/url`, { url }),
    click: async (selector) => command('POST', `${session}/element/${await find(selector)}/click`, {}),
    // As a person types them. For a field with a file, `text` is its path.
    type: async (selector, text) => command('POST', `${session}/element/${await find(selector)}/value`, { text }),
  }
}

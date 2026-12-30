// The worker's side of the protocol in docs/rfcs/RFC-0013-browser-build-and-demo.md#worker-protocol.
// It runs guests in hematome.wasm in short turns, so that the worker can take messages between them.

// How long a turn is, and how many steps there are between two looks at the clock.
const TURN_MS = 50
const SLICE = 20_000n

const PAUSED = 1, REFUSED = 3
const REPORT = 0, TRANSCRIPT = 1, TRACE = 2, ERROR = 3, CALLS = 4

const bytes = (x) => x instanceof Uint8Array
const shapes = {
  load: { module: (x) => x instanceof WebAssembly.Module },
  run: { guest: bytes, config: (x) => typeof x === 'string' },
  replay: { guest: bytes, transcript: bytes },
  pause: { on: (x) => typeof x === 'boolean' },
  stop: {},
}

// Whether `message` has the type and the fields of a request.
const isRequest = (message) => typeof message === 'object' && message !== null && Number.isSafeInteger(message.id)
  && Object.hasOwn(shapes, message.type) && Object.entries(shapes[message.type]).every(([field, fits]) => fits(message[field]))

// Returns the function that takes the messages of the page. `post` sends an answer. Only a test passes
// `instantiate`.
export function host(post, instantiate = (module) => new WebAssembly.Instance(module, {}).exports) {
  let module
  let current

  async function drive(run, open) {
    try {
      // A new instance for each run. A trap in Blood leaves the old one unusable, and nothing of one
      // guest can get to the next.
      const wasm = instantiate(module)
      wasm.__wasm_call_ctors()
      const buffer = (length) => [wasm.blood_alloc(Math.max(length, 1), 16) >>> 0, length]
      const put = (data) => {
        const at = buffer(data.length)
        new Uint8Array(wasm.memory.buffer, ...at).set(data)
        return at
      }
      const read = (what) => {
        const out = buffer(Number(wasm.hm_read(session, what, 0, 0)))
        wasm.hm_read(session, what, ...out)
        return new Uint8Array(wasm.memory.buffer, ...out).slice()
      }
      const json = (what) => JSON.parse(new TextDecoder().decode(read(what)))
      const session = open(wasm, put)
      if (session === 0n) throw new Error('there is no room for a session')

      // `steps` is at least the number of steps so far.
      for (let steps = 0; ;) {
        let status
        const end = performance.now() + TURN_MS
        do {
          status = wasm.hm_step(session, SLICE)
          steps += Number(SLICE)
        } while (status === PAUSED && performance.now() < end)
        if (status === REFUSED) return post({ id: run.id, type: 'failed', ...json(ERROR) })
        if (status !== PAUSED) {
          const trace = read(TRACE)
          if (trace.length > 0) post({ id: run.id, type: 'trace', trace })
          return post({ id: run.id, type: 'done', report: json(REPORT), inspection: json(CALLS), transcript: read(TRANSCRIPT) })
        }
        post({ id: run.id, type: 'progress', steps, paused: false })
        // Messages arrive here. After a pause, the next one can end it.
        await new Promise((resolve) => setTimeout(resolve))
        while (run.paused && !run.stopped) {
          post({ id: run.id, type: 'progress', steps, paused: true })
          await new Promise((resolve) => { run.wake = resolve })
        }
        if (run.stopped) return post({ id: run.id, type: 'failed', kind: 'stopped', message: 'the run was stopped' })
      }
    } catch (error) {
      post({ id: run.id, type: 'failed', kind: 'defect', message: String(error?.message ?? error) })
    } finally {
      if (current === run) current = undefined
    }
  }

  function start(id, open) {
    if (!module) return post({ id, type: 'failed', kind: 'defect', message: 'nothing is loaded' })
    if (current) return post({ id, type: 'failed', kind: 'busy', message: 'another run has not ended' })
    current = { id, paused: false, stopped: false, wake() {} }
    drive(current, open)
  }

  return (message) => {
    if (!isRequest(message)) return
    const { id, type, guest, config, transcript } = message
    if (type === 'load') {
      module = message.module
      return post({ id, type: 'ready' })
    }
    if (type === 'run') return start(id, (wasm, put) => wasm.hm_open(...put(guest), ...put(new TextEncoder().encode(config))))
    if (type === 'replay') return start(id, (wasm, put) => wasm.hm_replay(...put(guest), ...put(transcript)))
    if (current?.id !== id) return
    if (type === 'pause') current.paused = message.on
    else current.stopped = true
    current.wake()
  }
}

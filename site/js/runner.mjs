// The page's side of the protocol in docs/rfcs/RFC-0013-browser-build-and-demo.md#worker-protocol.
// A run ends with `done` or `failed`, also if the worker hangs or dies. The next one gets a new worker then.

const isObject = (x) => typeof x === 'object' && x !== null
const kinds = {
  ready: () => true,
  progress: (m) => Number.isSafeInteger(m.steps) && typeof m.paused === 'boolean',
  trace: (m) => m.trace instanceof Uint8Array,
  done: (m) => isObject(m.report) && isObject(m.inspection) && m.transcript instanceof Uint8Array,
  failed: (m) => typeof m.kind === 'string' && typeof m.message === 'string',
}
const isAnswer = (m) => isObject(m) && Object.hasOwn(kinds, m.type) && kinds[m.type](m)

const browser = () => new Worker(new URL('worker.mjs', import.meta.url), { type: 'module' })

export class Runner {
  #module
  #spawn
  #patience
  // Undefined before the first run and after a worker that hung or died.
  #worker
  #ready
  #run
  #ids = 0

  // `module` is hematome.wasm, compiled. A worker that says nothing for `patience` milliseconds during a
  // run is replaced.
  constructor(module, { spawn = browser, patience = 5000 } = {}) {
    this.#module = module
    this.#spawn = spawn
    this.#patience = patience
  }

  // `config` is the object that RFC-0013 describes. `listener` gets the `progress` and `trace` messages.
  // Each function returns a promise of the `done` or `failed` message. Text in it can come from the
  // guest, so show it only as text.
  run(guest, config, listener) { return this.#begin({ type: 'run', guest, config: JSON.stringify(config) }, listener) }
  replay(guest, transcript, listener) { return this.#begin({ type: 'replay', guest, transcript }, listener) }

  get active() { return this.#run !== undefined }

  // These two do nothing without a run.
  pause(on) {
    if (this.#run) this.#run.paused = on
    this.#send({ type: 'pause', on })
  }
  stop() { this.#send({ type: 'stop' }) }

  // Ends the worker, and the run if there is one.
  close() { this.#drop('stopped', 'the run was stopped') }

  #begin(message, listener = () => {}) {
    if (this.#run) throw new Error('another run has not ended')
    if (!this.#worker) this.#start()
    return new Promise((resolve) => {
      this.#run = { id: ++this.#ids, listener, resolve, paused: false }
      this.#send(message)
    })
  }

  #start() {
    const worker = this.#worker = this.#spawn()
    this.#ready = false
    worker.onmessage = ({ data }) => { if (worker === this.#worker && isAnswer(data)) this.#receive(data) }
    worker.onerror = (event) => {
      event.preventDefault?.()
      if (worker === this.#worker) this.#drop('defect', 'the worker failed')
    }
    worker.postMessage({ id: 0, type: 'load', module: this.#module })
  }

  #send(message) {
    if (!this.#run) return
    this.#worker.postMessage({ id: this.#run.id, ...message })
    this.#watch()
  }

  #receive(message) {
    // How long the worker takes to load depends on the network, so nobody waits for that.
    if (message.type === 'ready') this.#ready = true
    else if (message.id !== this.#run?.id) return
    this.#watch()
    if (message.type === 'done' || message.type === 'failed') this.#end(message)
    else if (message.type !== 'ready') {
      // A worker that is paused has nothing more to say.
      if (message.paused && this.#run.paused) clearTimeout(this.#run.timer)
      this.#run.listener(message)
    }
  }

  #watch() {
    if (!this.#run || !this.#ready) return
    clearTimeout(this.#run.timer)
    this.#run.timer = setTimeout(() => this.#drop('unresponsive', 'the worker did not answer, so it was ended'), this.#patience)
  }

  #drop(kind, message) {
    this.#worker?.terminate()
    this.#worker = undefined
    this.#end({ type: 'failed', kind, message })
  }

  #end(message) {
    const run = this.#run
    if (!run) return
    clearTimeout(run.timer)
    this.#run = undefined
    run.resolve(message)
  }
}

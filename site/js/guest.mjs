// Runs guests in a worker, so that nothing the machine does can hold up the page.
const compiled = WebAssembly.compileStreaming(fetch(new URL('../demo/hematome-site.wasm', import.meta.url)))

onmessage = async ({ data: { id, guest, argument, fuel } }) => {
  try {
    const module = await compiled
    if (WebAssembly.Module.imports(module).length) throw new Error('the machine has imports')
    // A new instance for each run, because a trap in Blood leaves an instance unusable.
    const machine = (await WebAssembly.instantiate(module, {})).exports
    machine.__wasm_call_ctors()
    const input = machine.blood_alloc(guest.length, 16) >>> 0
    new Uint8Array(machine.memory.buffer, input, guest.length).set(guest)
    const room = 8 << 20
    const output = machine.blood_alloc(room, 16) >>> 0
    const result = BigInt.asUintN(64, machine.hmsite_run(input, guest.length, argument, BigInt(fuel), output, room))
    if (result >= 0x100000000n) throw new Error(`the machine refused the module, reason ${result - 0x100000000n}`)
    if (result > BigInt(room)) throw new Error(`it took ${Number(result) / 64 - 1 | 0} steps, and this page keeps ${room / 64 - 1}. Use less fuel`)
    const trace = new Uint8Array(machine.memory.buffer, output, Number(result)).slice()
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', trace))
    postMessage({ id, trace, sha256: [...digest].map((b) => b.toString(16).padStart(2, '0')).join('') }, [trace.buffer])
  } catch (error) {
    postMessage({ id, problem: error.message })
  }
}

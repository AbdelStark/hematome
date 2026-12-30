// A module that the visitor chooses. It never leaves the page: no link has it, and nothing sends it.

// The largest module that hematome decodes.
export const MAX_BYTES = 8 * 1024 * 1024

// The bytes of a chosen file. One that is too large is refused before it is read.
export async function readModule(file) {
  if (file.size > MAX_BYTES) throw new Error(`The file has ${file.size.toLocaleString('en')} bytes. hematome takes modules of up to ${MAX_BYTES.toLocaleString('en')}.`)
  return new Uint8Array(await file.arrayBuffer())
}

// What such a module gets, in the form of an escape case and its manifest. Each host and file is made up.
export const manifest = {
  schema: 'hematome.manifest/1',
  // The limits of the demo in docs/spec/03-data-model.md.
  limits: { fuel: 5_000_000, max_memory_pages: 64 },
  net: { allow: [{ scheme: 'https', host: 'api.example.com', methods: ['GET', 'POST'], path_prefix: '/' }] },
  fs: { mounts: [{ guest: '/data', source: 'data', write: true }] },
  clock: { mode: 'virtual' },
  secret: { grants: [{ name: 'token', use: 'bearer', hosts: ['api.example.com'] }] },
  fuel: { readable: true },
}
export const caseOf = (entry, args) => ({
  about: 'It may read and write in the folder /data, which has the file notes.txt. It may send GET and POST requests to https://api.example.com, and the first one gets a reply. It may read the clock and the fuel, and attach a secret to a request without seeing it.',
  entry,
  args: args.split(',').map((a) => a.trim()).filter(Boolean),
  canaries: ['fresh'],
  files: [{ mount: 0, path: 'notes.txt', contents: 'Hello from the host.\n' }],
  replies: [{ status: 200, body: 'Hello from the network.\n' }],
})

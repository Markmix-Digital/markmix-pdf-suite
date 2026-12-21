// Ghostscript (AGPL, compiled to WebAssembly) for high-quality PDF compression.
// Only in the apps: the engine files are shipped in /engines/gs and never downloaded on the web.
self.onmessage = async (e: MessageEvent<{ id: number; bytes: Uint8Array; args: string[] }>) => {
  const { id, bytes, args } = e.data
  try {
    const { default: createGs } = await import(/* @vite-ignore */ `${location.origin}/engines/gs/gs.mjs`)
    const errors: string[] = []
    const gs = await createGs({ locateFile: (f: string) => `/engines/gs/${f}`, print: () => {}, printErr: (t: string) => errors.push(t) })
    gs.FS.writeFile('/in.pdf', bytes)
    let code: number
    try { code = gs.callMain([...args, '-sOutputFile=/out.pdf', '/in.pdf']) } catch (err: any) { code = typeof err?.status === 'number' ? err.status : 1 }
    if (code !== 0) throw new Error(errors.slice(-3).join(' ') || 'Ghostscript could not process this PDF')
    const out = gs.FS.readFile('/out.pdf') as Uint8Array
    ;(self as any).postMessage({ id, out }, [out.buffer])
  } catch (err: any) {
    (self as any).postMessage({ id, error: err?.message || String(err) })
  }
}

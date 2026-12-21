// Runs qpdf (WebAssembly) in the background so the page never freezes.
// The engine file is fetched once (then served from the browser's cache) and each job gets a
// fresh instance, so one job can never leave the next one in a bad state.
import createModule from '@neslinesli93/qpdf-wasm'
import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url'

let warmed: Promise<unknown> | null = null
const warm = () => (warmed ??= fetch(wasmUrl).then(r => r.arrayBuffer()).catch(() => { warmed = null }))

self.onmessage = async (e: MessageEvent<{ id: number; args?: string[]; inputs?: Record<string, Uint8Array>; outputPath?: string; warm?: boolean }>) => {
  const { id, args, inputs, outputPath } = e.data
  try {
    if (e.data.warm) { await warm(); (self as any).postMessage({ id, ok: true }); return }
    const errors: string[] = []
    const qpdf = await (createModule as any)({
      locateFile: () => wasmUrl,
      print: () => {},
      printErr: (t: string) => errors.push(t)
    })
    for (const [path, data] of Object.entries(inputs!)) qpdf.FS.writeFile(path, data)
    let code: number
    try { code = qpdf.callMain(args) } catch (err: any) { code = typeof err?.status === 'number' ? err.status : 2 }
    // qpdf exit code 3 = success with warnings
    if (code !== 0 && code !== 3) {
      const msg = errors.join(' ')
      throw new Error(/invalid password/i.test(msg) ? 'Wrong password' : msg || 'The PDF could not be processed')
    }
    const out = qpdf.FS.readFile(outputPath) as Uint8Array
    ;(self as any).postMessage({ id, out }, [out.buffer])
  } catch (err: any) {
    (self as any).postMessage({ id, error: err?.message || String(err) })
  }
}

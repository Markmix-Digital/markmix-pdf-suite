// LibreOffice (MPL-2.0) compiled to WebAssembly: near-perfect Word, Excel and PowerPoint to PDF.
// Apps only (about 250 MB, built in). It starts in the background the first time it's needed and
// is reused after that. If it can't run (e.g. a phone low on memory), the lighter converter is used.
import { HQ } from './platform'

let converter: Promise<any> | null = null
let failed = false

export const libreOfficeAvailable = () => HQ && !failed && typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated

function start(onProgress?: (v: number, l: string) => void) {
  converter ??= (async () => {
    const { WorkerBrowserConverter } = await import('@matbee/libreoffice-converter/browser')
    const base = `${location.origin}/engines/libreoffice/`
    const c = new WorkerBrowserConverter({
      sofficeJs: `${base}soffice.js`,
      sofficeWasm: `${base}soffice.wasm`,
      sofficeData: `${base}soffice.data`,
      sofficeWorkerJs: `${base}soffice.worker.js`,
      browserWorkerJs: `${base}browser.worker.global.js`,
      onProgress: (i: { percent: number; message: string }) => onProgress?.(Math.min(0.5, i.percent / 200), 'Starting LibreOffice (first time takes a moment)…')
    } as any)
    const t = performance.now()
    await c.initialize()
    console.info(`[engine] libreoffice started in ${Math.round(performance.now() - t)} ms`)
    return c
  })().catch(e => { converter = null; failed = true; throw e })
  return converter
}

/** Start LibreOffice early (when an Office tool opens), so converting feels instant. */
export function warmLibreOffice() { if (libreOfficeAvailable()) start().catch(() => {}) }

/** Convert an Office file to PDF with LibreOffice. */
export async function officeToPdf(file: File, onProgress: (v: number, l: string) => void): Promise<Uint8Array> {
  const c = await start(onProgress)
  onProgress(0.6, 'Converting with LibreOffice…')
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
  // Safety net: if LibreOffice hasn't finished in 3 minutes, stop it and use the built-in converter.
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('LibreOffice took too long')), 180_000) })
  let res: any
  try {
    res = await Promise.race([c.convert(new Uint8Array(await file.arrayBuffer()), { outputFormat: 'pdf', inputFormat: ext || undefined }, file.name), timeout])
  } catch (e) {
    try { await c.destroy() } catch { /* already gone */ }
    converter = null; failed = true
    throw e
  } finally { clearTimeout(timer) }
  console.info('[engine] libreoffice ok')
  return res.data as Uint8Array
}

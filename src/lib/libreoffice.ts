// LibreOffice (MPL-2.0) compiled to WebAssembly: near-perfect Word, Excel and PowerPoint to PDF.
// Apps only (about 250 MB, built in). It warms up quietly in the background when the app opens.
// Conversions never wait long for it: if it isn't ready yet, the built-in converter is used.
import { HQ, MOBILE } from './platform'

type State = 'idle' | 'starting' | 'ready' | 'failed'
let state: State = 'idle'
let converter: Promise<any> | null = null
const listeners = new Set<(s: State) => void>()
const set = (s: State) => { state = s; listeners.forEach(f => f(s)) }
export const libreOfficeState = () => state
export function onLibreOfficeState(f: (s: State) => void) { listeners.add(f); return () => { listeners.delete(f) } }

// The Linux system browser engine (WebKitGTK) can't run it (it never finishes starting), so the
// Linux app leaves it out and uses the built-in converter. Windows, macOS and Android use it.
const linuxDesktop = typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent) && !/Android|Chrome\//.test(navigator.userAgent)
export const libreOfficeAvailable = () => HQ && !MOBILE && !linuxDesktop && state !== 'failed' && typeof SharedArrayBuffer !== 'undefined' && crossOriginIsolated

function start() {
  if (!libreOfficeAvailable()) return Promise.reject(new Error('LibreOffice is not available on this device'))
  converter ??= (async () => {
    set('starting')
    const { WorkerBrowserConverter } = await import('@matbee/libreoffice-converter/browser')
    const base = `${location.origin}/engines/libreoffice/`
    const c = new WorkerBrowserConverter({
      sofficeJs: `${base}soffice.js`,
      sofficeWasm: `${base}soffice.wasm`,
      sofficeData: `${base}soffice.data`,
      sofficeWorkerJs: `${base}soffice.worker.js`,
      browserWorkerJs: `${base}browser.worker.global.js`
    } as any)
    const t = performance.now()
    await c.initialize()
    console.info(`[engine] libreoffice started in ${Math.round(performance.now() - t)} ms`)
    set('ready')
    return c
  })().catch(e => { converter = null; set('failed'); throw e })
  return converter
}

/** Start LibreOffice in the background (app start, or when an Office tool opens). */
export function warmLibreOffice() { if (libreOfficeAvailable()) start().catch(() => {}) }

const wait = (ms: number) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error('LibreOffice is still starting')), ms))

/**
 * Convert an Office file to PDF with LibreOffice. maxWaitMs: how long to wait for LibreOffice to
 * finish starting (formats only LibreOffice can read wait longer).
 */
export async function officeToPdf(file: File, onProgress: (v: number, l: string) => void, maxWaitMs = 20_000): Promise<Uint8Array> {
  if (state !== 'ready') onProgress(0.05, 'Starting LibreOffice…')
  const c = await Promise.race([start(), wait(maxWaitMs)])
  onProgress(0.3, 'Converting with LibreOffice…')
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
  // Safety net: if a conversion hasn't finished in 3 minutes, stop LibreOffice and use the built-in converter.
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('LibreOffice took too long')), 180_000) })
  try {
    const res: any = await Promise.race([c.convert(new Uint8Array(await file.arrayBuffer()), { outputFormat: 'pdf', inputFormat: ext || undefined }, file.name), timeout])
    console.info('[engine] libreoffice ok')
    return res.data as Uint8Array
  } catch (e) {
    if (String((e as Error)?.message).includes('too long')) { try { await c.destroy() } catch { /* gone */ } converter = null; set('failed') }
    throw e
  } finally { clearTimeout(timer) }
}

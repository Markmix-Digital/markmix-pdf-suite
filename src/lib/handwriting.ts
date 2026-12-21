import { DESKTOP, oneTime, setupTransformers } from './platform'
// Handwriting recognition with TrOCR (Microsoft, MIT licence) running on the device via Transformers.js.
// The model reads one line at a time, so we first split the page into lines.
export const HW_MODEL = 'Xenova/trocr-small-handwritten'
export const HW_MODEL_SIZE = '65 MB'

let pipe: Promise<any> | null = null

export function loadHandwriting(onProgress?: (v: number, label: string) => void) {
  if (!pipe) {
    pipe = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers')
      setupTransformers(env)
      const files: Record<string, { loaded: number; total: number }> = {}
      // The small quantized model runs best on the processor (wasm) and keeps the download small.
      const device = 'wasm'
      return pipeline('image-to-text', HW_MODEL, {
        dtype: 'q8',
        device,
        progress_callback: (e: any) => {
          if (e.status === 'progress' && e.file) {
            files[e.file] = { loaded: e.loaded, total: e.total }
            const all = Object.values(files)
            const v = all.reduce((a, f) => a + f.loaded, 0) / Math.max(1, all.reduce((a, f) => a + f.total, 0))
            onProgress?.(v * 0.5, `${DESKTOP ? 'Loading handwriting model' : 'Downloading handwriting model'}${oneTime(HW_MODEL_SIZE)}… ${Math.round(v * 100)}%`)
          }
        }
      } as any)
    })().catch(e => { pipe = null; throw e })
  }
  return pipe
}

/** Find the rows of writing on a page and return each line as its own image. */
export function splitLines(src: HTMLCanvasElement): HTMLCanvasElement[] {
  const w = src.width, h = src.height
  const g = src.getContext('2d', { willReadFrequently: true })!
  const d = g.getImageData(0, 0, w, h).data
  // Even out lighting, then mark "ink" pixels.
  const q = document.createElement('canvas'); q.width = Math.max(8, w >> 3); q.height = Math.max(8, h >> 3)
  const qg = q.getContext('2d', { willReadFrequently: true })!
  qg.filter = `blur(${Math.max(3, q.width / 30)}px)`; qg.drawImage(src, 0, 0, q.width, q.height)
  const bg = qg.getImageData(0, 0, q.width, q.height).data
  const ink = new Uint8Array(w * h)
  const rows = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    const qy = Math.min(q.height - 1, (y >> 3))
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, qi = (qy * q.width + Math.min(q.width - 1, x >> 3)) * 4
      const L = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
      const B = Math.max(40, bg[qi] * 0.299 + bg[qi + 1] * 0.587 + bg[qi + 2] * 0.114)
      if (L / B < 0.72) { ink[y * w + x] = 1; rows[y]++ }
    }
  }
  // Smooth the row profile and find bands of writing.
  const smooth = new Float32Array(h)
  const r = Math.max(2, Math.round(h / 300))
  for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += rows[yy]; n++ } } smooth[y] = s / n }
  const max = Math.max(...smooth)
  const thr = Math.max(2, max * 0.06)
  const bands: [number, number][] = []
  let start = -1
  for (let y = 0; y <= h; y++) {
    const on = y < h && smooth[y] > thr
    if (on && start < 0) start = y
    if (!on && start >= 0) { if (y - start > h / 120) bands.push([start, y]); start = -1 }
  }
  // Merge bands that are too close (parts of the same line).
  const merged: [number, number][] = []
  const avg = bands.reduce((a, [s, e]) => a + (e - s), 0) / Math.max(1, bands.length)
  for (const b of bands) {
    const last = merged[merged.length - 1]
    if (last && b[0] - last[1] < avg * 0.35) last[1] = b[1]
    else merged.push([...b])
  }
  const lines: HTMLCanvasElement[] = []
  for (const [s, e] of merged) {
    const pad = Math.round((e - s) * 0.25)
    const y0 = Math.max(0, s - pad), y1 = Math.min(h, e + pad)
    let x0 = w, x1 = 0
    for (let y = s; y < e; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x }
    if (x1 <= x0) continue
    x0 = Math.max(0, x0 - pad); x1 = Math.min(w, x1 + pad)
    const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0
    c.getContext('2d')!.drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height)
    lines.push(c)
  }
  return lines.length ? lines : [src]
}

/** Has the handwriting model already been downloaded on this device? */
export async function handwritingReady(): Promise<boolean> {
  if (DESKTOP) return true
  try {
    const cache = await caches.open('transformers-cache')
    const keys = await cache.keys()
    return keys.some(k => k.url.includes('trocr-small-handwritten') && k.url.includes('decoder'))
  } catch { return false }
}

export async function readHandwriting(page: HTMLCanvasElement, onProgress: (v: number, label: string) => void): Promise<string> {
  const reader = await loadHandwriting(onProgress)
  const lines = splitLines(page)
  const out: string[] = []
  // Several lines at a time: much faster than one by one, especially on the graphics chip.
  const BATCH = 4
  for (let i = 0; i < lines.length; i += BATCH) {
    onProgress(0.5 + (0.5 * i) / lines.length, `Reading lines ${i + 1}–${Math.min(lines.length, i + BATCH)} of ${lines.length}…`)
    const batch = lines.slice(i, i + BATCH).map(c => c.toDataURL('image/png'))
    const res = await reader(batch.length === 1 ? batch[0] : batch, { max_new_tokens: 64 })
    const list = (Array.isArray(res) ? res : [res]).map((r: any) => (Array.isArray(r) ? r[0] : r)?.generated_text ?? '')
    for (const text of list) if (text.trim()) out.push(text.trim())
  }
  return out.join('\n')
}

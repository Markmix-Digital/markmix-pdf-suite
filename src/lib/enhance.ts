// AI super-resolution (ESRGAN, ~1 MB model, served from our own site) for the Image Enhancer.
// It runs in its own background thread (src/workers/ai.worker.ts) so the page never freezes.
// The quick photo fixes run in the pixel worker (src/workers/pixels.worker.ts).
import { canvasImg, imgCanvas } from './pixels'
import { MOBILE } from './platform'

/** AI only helps photos that are small or blurry from compression; big photos already have the pixels. */
export const AI_MAX_SIDE = 1600

let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; progress?: (v: number) => void }>()

function get() {
  if (!worker) {
    worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent) => {
      const w = waiting.get(e.data.id)
      if (!w) return
      if ('progress' in e.data) { w.progress?.(e.data.progress); return }
      waiting.delete(e.data.id)
      e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.result)
    }
    worker.onerror = () => { for (const w of waiting.values()) w.reject(new Error('The AI could not load')); waiting.clear(); worker = null }
  }
  return worker
}
function call<T>(msg: any, transfer: Transferable[] = [], progress?: (v: number) => void): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => { waiting.set(id, { resolve, reject, progress }); get().postMessage({ ...msg, id }, transfer) })
}

let ready: Promise<{ backend: string; software: boolean }> | null = null
/** Start the AI engine in the background (about 2 MB the first time, then cached). */
export function preloadAI() {
  ready ??= call<{ backend: string; software: boolean }>({ op: 'init' }).catch(e => { ready = null; throw e })
  return ready
}

/** True when this device has real graphics support. Without it the AI would take minutes, so we skip it. */
export async function aiAvailable() {
  try { const r = await preloadAI(); return !r.software } catch { return false }
}

/**
 * Stop the AI run that's in progress (the visitor changed a setting, or it's too slow). The worker is
 * shut down, which always works even mid-calculation; the model is cached, so restarting is quick.
 */
export function cancelAI() {
  if (!worker || !waiting.size) return
  worker.terminate()
  worker = null
  ready = null
  for (const w of waiting.values()) w.reject(new Error('cancelled'))
  waiting.clear()
}

export async function upscaleAI(c: HTMLCanvasElement, scale: 2 | 4, onProgress: (v: number) => void): Promise<HTMLCanvasElement> {
  const img = canvasImg(c)
  const out = await call<{ data: Uint8ClampedArray; width: number; height: number }>({ op: 'upscale', scale, light: MOBILE, data: img.data, width: img.width, height: img.height }, [img.data.buffer], onProgress)
  return imgCanvas(out)
}

export function resizeTo(src: HTMLCanvasElement, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, w, h)
  return c
}

// Talks to the background pixel worker (src/workers/pixels.worker.ts).
import type { EnhanceOpts, Pt, ScanFilter } from '../workers/pixels.worker'
export type { EnhanceOpts, Pt, ScanFilter }

type Img = { data: Uint8ClampedArray; width: number; height: number }
let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()

function get() {
  if (!worker) {
    worker = new Worker(new URL('../workers/pixels.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: any; error?: string }>) => {
      const w = waiting.get(e.data.id)
      if (!w) return
      waiting.delete(e.data.id)
      e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.result)
    }
  }
  return worker
}

function call<T>(op: string, args: any[], transfer: Transferable[] = []): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    get().postMessage({ id, op, args }, transfer)
  })
}

export function canvasImg(c: HTMLCanvasElement): Img {
  const im = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)
  return { data: im.data, width: im.width, height: im.height }
}
export function imgCanvas(img: Img): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  c.getContext('2d')!.putImageData(new ImageData(img.data as unknown as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0)
  return c
}

/** Each call sends the pixels to the worker (moved, not copied) and gets new pixels back. */
const send = (img: Img) => [img.data.buffer]

export const enhancePixels = (c: HTMLCanvasElement, o: EnhanceOpts) => { const i = canvasImg(c); return call<Img>('enhance', [i, o], send(i)).then(imgCanvas) }
export const detectCorners = (c: HTMLCanvasElement) => { const i = canvasImg(c); return call<Pt[]>('detectCorners', [i], send(i)) }
export const warpPage = (c: HTMLCanvasElement, corners: Pt[], maxSide = 2200) => { const i = canvasImg(c); return call<Img>('warp', [i, corners, maxSide], send(i)).then(imgCanvas) }
export const filterPage = (c: HTMLCanvasElement, f: ScanFilter) => { const i = canvasImg(c); return call<Img>('scanFilter', [i, f], send(i)).then(imgCanvas) }
export const rotatePixels = (c: HTMLCanvasElement) => { const i = canvasImg(c); return call<Img>('rotate90', [i], send(i)).then(imgCanvas) }

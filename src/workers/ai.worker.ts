/// <reference lib="webworker" />
// AI detail restore (ESRGAN) running in its own background thread, so the page never freezes,
// even on phones with slow graphics. Model files (~1 MB) are served from our own site.
import * as tf from '@tensorflow/tfjs'
import Upscaler from 'upscaler'
import x2 from '@upscalerjs/esrgan-slim/2x'
import x4 from '@upscalerjs/esrgan-slim/4x'
import m2 from '@upscalerjs/esrgan-medium/2x'
import m4 from '@upscalerjs/esrgan-medium/4x'

const post = (m: any, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t)
// The apps carry ESRGAN-medium (sharper, more natural detail); the website uses the light ESRGAN-slim.
// Phones (the page tells us in each request) use the light model even in the apps: medium is far too slow there.
const APP = import.meta.env.VITE_DESKTOP === '1'
let HQ = APP
const def = (d: any, scale: number) => {
  const m = { ...(HQ ? (scale === 2 ? m2 : m4) : d), path: `/engines/${HQ ? 'esrgan-medium' : 'esrgan-slim'}/x${scale}/model.json` }
  delete m.name; delete m.version; return m
}

let setup: Promise<{ backend: string; software: boolean }> | null = null
function init() {
  setup ??= (async () => {
    const gpu = (navigator as any).gpu
    if (gpu) {
      try {
        if (await gpu.requestAdapter()) { await import('@tensorflow/tfjs-backend-webgpu'); await tf.setBackend('webgpu') }
      } catch { /* fall back to WebGL */ }
    }
    if (tf.getBackend() !== 'webgpu') { try { await tf.setBackend('webgl') } catch { await tf.setBackend('cpu') } }
    await tf.ready()
    // Software graphics (no real GPU) would take minutes: treat it like no GPU.
    let software = tf.getBackend() === 'cpu'
    try {
      const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null
      const ext = gl?.getExtension('WEBGL_debug_renderer_info')
      const renderer = String(ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '')
      if (tf.getBackend() === 'webgl' && /swiftshader|llvmpipe|software/i.test(renderer)) software = true
    } catch { /* unknown: assume fine */ }
    if (import.meta.env.VITE_FORCE_AI) software = false // testing only
    return { backend: tf.getBackend(), software }
  })()
  return setup
}

const ups: Partial<Record<2 | 4, any>> = {}
let abort: AbortController | null = null

self.onmessage = async (e: MessageEvent) => {
  const { op, id } = e.data
  try {
    if (op === 'init') { post({ id, result: await init() }); return }
    if (op === 'cancel') { abort?.abort(); return }
    if (op === 'upscale') {
      await init()
      const { data, width, height, scale, light } = e.data as { data: Uint8ClampedArray; width: number; height: number; scale: 2 | 4; light?: boolean }
      if (light && HQ) { HQ = false; for (const k in ups) delete (ups as any)[k] }
      ups[scale] ??= new Upscaler({ model: def(scale === 2 ? x2 : x4, scale) })
      const input = tf.tidy(() => tf.tensor3d(new Int32Array(data), [height, width, 4], 'int32').slice([0, 0, 0], [height, width, 3]))
      abort = new AbortController()
      const out = await ups[scale].upscale(input, {
        output: 'tensor', patchSize: tf.getBackend() === 'cpu' ? 64 : 160, padding: 6, signal: abort.signal,
        progress: (p: number) => post({ id, progress: p })
      }) as tf.Tensor3D
      input.dispose()
      const [h, w] = out.shape
      const rgb = await tf.tidy(() => out.clipByValue(0, 255).cast('int32')).data()
      out.dispose()
      const rgba = new Uint8ClampedArray(w * h * 4)
      for (let i = 0, j = 0; i < w * h; i++, j += 3) { rgba[i * 4] = rgb[j]; rgba[i * 4 + 1] = rgb[j + 1]; rgba[i * 4 + 2] = rgb[j + 2]; rgba[i * 4 + 3] = 255 }
      post({ id, result: { data: rgba, width: w, height: h } }, [rgba.buffer])
    }
  } catch (err: any) {
    post({ id, error: err?.name === 'AbortError' || /abort/i.test(err?.message ?? '') ? 'cancelled' : (err?.message || String(err)) })
  }
}

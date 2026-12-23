// Background removal on the device, with two AI models:
//  • "people" (default): MODNet (Apache-2.0), a small portrait model, about 7 MB plus a shared ~8 MB engine.
//    Fast, and ideal for passport photos, selfies and portraits.
//  • "objects": IMG.LY's ISNet (AGPL-3.0), about 40 MB. Better for products, animals and anything else.
// Both download once and are then cached by the browser, so they also work offline.
import { HQ_AI, IMGLY_PATH, oneTime, setupTransformers } from './platform'

export type BgMode = 'people' | 'objects'
export const BG_SIZES: Record<BgMode, string> = { people: '15 MB', objects: '45 MB' }

type Progress = (v: number, label: string) => void

let modnet: Promise<{ model: any; processor: any; RawImage: any }> | null = null

function loadModnet(onProgress?: Progress) {
  modnet ??= (async () => {
    const { AutoModel, AutoProcessor, RawImage, env } = await import('@huggingface/transformers')
    setupTransformers(env)
    const files: Record<string, { loaded: number; total: number }> = {}
    const progress_callback = (e: any) => {
      if (e.status !== 'progress' || !e.file) return
      files[e.file] = { loaded: e.loaded, total: e.total }
      const all = Object.values(files)
      const v = all.reduce((a, f) => a + f.loaded, 0) / Math.max(1, all.reduce((a, f) => a + f.total, 0))
      onProgress?.(v * 0.6, `Getting the AI ready${oneTime(BG_SIZES.people)}… ${Math.round(v * 100)}%`)
    }
    const [model, processor] = await Promise.all([
      AutoModel.from_pretrained('Xenova/modnet', { dtype: HQ_AI ? 'fp32' : 'q8', device: 'wasm', progress_callback } as any),
      AutoProcessor.from_pretrained('Xenova/modnet', { progress_callback } as any)
    ])
    return { model, processor, RawImage }
  })().catch(e => { modnet = null; throw e })
  return modnet
}

/** Start downloading the portrait model in the background (used when a tool opens on a good connection). */
export const preloadPeopleModel = () => loadModnet().catch(() => {})

async function removeWithModnet(image: Blob, onProgress?: Progress): Promise<Blob> {
  const { model, processor, RawImage } = await loadModnet(onProgress)
  onProgress?.(0.65, 'Removing background…')
  const img = await RawImage.fromBlob(image)
  const { pixel_values } = await processor(img)
  const { output } = await model({ input: pixel_values })
  const mask = await RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(img.width, img.height)
  onProgress?.(0.9, 'Finishing…')
  const bmp = await createImageBitmap(image)
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const px = g.getImageData(0, 0, c.width, c.height)
  const m = mask.data as Uint8Array
  for (let i = 0; i < m.length; i++) {
    // Tidy the edge: near-transparent becomes fully transparent, near-solid fully solid.
    const a = m[i]
    px.data[i * 4 + 3] = a < 18 ? 0 : a > 235 ? 255 : a
  }
  g.putImageData(px, 0, 0)
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Could not save the image'))), 'image/png'))
}

async function removeWithIsnet(image: Blob, onProgress?: Progress): Promise<Blob> {
  const { removeBackground } = await import('@imgly/background-removal')
  return removeBackground(image, {
    // The apps carry the higher-precision model for cleaner edges.
    model: HQ_AI ? 'isnet_fp16' : 'isnet_quint8',
    ...(IMGLY_PATH ? { publicPath: IMGLY_PATH } : {}),
    output: { format: 'image/png', quality: 1 },
    progress: (key: string, current: number, total: number) => {
      if (!onProgress || !total) return
      onProgress(current / total, key.startsWith('fetch') ? `Getting the AI ready${oneTime(BG_SIZES.objects)}…` : 'Removing background…')
    }
  })
}

export function removeBackground(image: Blob, onProgress?: Progress, mode: BgMode = 'people'): Promise<Blob> {
  return mode === 'objects' ? removeWithIsnet(image, onProgress) : removeWithModnet(image, onProgress)
}

/** Put a cut-out (transparent PNG) on a solid colour. */
export async function flattenOn(png: Blob, color: string): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(png)
  const c = document.createElement('canvas')
  c.width = bmp.width; c.height = bmp.height
  const g = c.getContext('2d')!
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0)
  bmp.close()
  return c
}

// Image compression in the background with top-quality open-source encoders:
// MozJPEG (JPEG), OxiPNG (lossless PNG) and libwebp (WebP), all compiled to WebAssembly.
import { encode as encodeJpeg } from '@jsquash/jpeg'
import { optimise as optimisePng } from '@jsquash/oxipng'
import { encode as encodeWebp } from '@jsquash/webp'

export type ShrinkOpts = { quality: number; maxPx?: number; format?: 'keep' | 'jpeg' | 'webp' }
export type ShrinkIn = { bytes: ArrayBuffer; type: string; opts: ShrinkOpts }
export type ShrinkOut = { bytes: ArrayBuffer; type: string; width: number; height: number } | null

async function pixels(bytes: ArrayBuffer, type: string, maxPx = 0, flatten = false) {
  const bmp = await createImageBitmap(new Blob([bytes], { type }), { imageOrientation: 'from-image' } as ImageBitmapOptions)
  const s = maxPx ? Math.min(1, maxPx / Math.max(bmp.width, bmp.height)) : 1
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s))
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })!
  if (flatten) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h) }
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  return { data: g.getImageData(0, 0, w, h), resized: s < 1 }
}

const hasAlpha = (d: ImageData) => { for (let i = 3; i < d.data.length; i += 16) if (d.data[i] < 255) return true; return false }

/** Smaller copy of an image at (visually) the same quality, or null if it can't be made smaller. */
async function shrink({ bytes, type, opts }: ShrinkIn): Promise<ShrinkOut> {
  const fmt = opts.format ?? 'keep'
  const isPng = /png/.test(type), isJpeg = /jpe?g/.test(type), isWebp = /webp/.test(type)
  let out: ArrayBuffer, outType: string, w = 0, h = 0

  if (fmt === 'keep' && isPng) {
    const { data, resized } = await pixels(bytes, type, opts.maxPx)
    w = data.width; h = data.height
    // Lossless: every pixel stays exactly the same.
    out = await optimisePng(resized ? data : bytes, { level: 3, interlace: false, optimiseAlpha: true })
    outType = 'image/png'
  } else if ((fmt === 'keep' && isWebp) || fmt === 'webp') {
    const { data } = await pixels(bytes, type, opts.maxPx)
    w = data.width; h = data.height
    out = await encodeWebp(data, { quality: Math.round(opts.quality * 100), method: 5 } as any)
    outType = 'image/webp'
  } else if ((fmt === 'keep' && isJpeg) || fmt === 'jpeg') {
    const { data } = await pixels(bytes, type, opts.maxPx, true)
    w = data.width; h = data.height
    out = await encodeJpeg(data, { quality: Math.round(opts.quality * 100), progressive: true, optimize_coding: true } as any)
    outType = 'image/jpeg'
  } else {
    // Other formats (BMP, TIFF...): a PNG if it has transparency, otherwise a high-quality JPEG.
    const { data } = await pixels(bytes, type, opts.maxPx)
    w = data.width; h = data.height
    if (hasAlpha(data)) { out = await optimisePng(data, { level: 3 }); outType = 'image/png' }
    else { out = await encodeJpeg(data, { quality: Math.round(opts.quality * 100), progressive: true } as any); outType = 'image/jpeg' }
  }
  return out.byteLength < bytes.byteLength ? { bytes: out, type: outType, width: w, height: h } : null
}

self.onmessage = async (e: MessageEvent<{ id: number; job: ShrinkIn }>) => {
  try {
    const r = await shrink(e.data.job)
    ;(self as any).postMessage({ id: e.data.id, result: r }, r ? [r.bytes] : [])
  } catch (err: any) {
    (self as any).postMessage({ id: e.data.id, error: err?.message || String(err) })
  }
}

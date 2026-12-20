import { canvasToBlob } from './files'

export const IMAGE_ACCEPT = 'image/*,.heic,.heif'

function isHeic(f: File) {
  return /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)
}

/** Decode any image the browser (or our HEIC decoder) can read, with phone rotation applied. */
export async function decodeImage(file: Blob & { name?: string }): Promise<ImageBitmap> {
  let blob: Blob = file
  if (isHeic(file as File)) {
    const { default: heic2any } = await import('heic2any')
    const r = await heic2any({ blob: file, toType: 'image/png' })
    blob = Array.isArray(r) ? r[0] : r
  }
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  } catch {
    throw new Error(`${(file as File).name ?? 'This image'} could not be opened`)
  }
}

export function bitmapToCanvas(bmp: ImageBitmap | HTMLCanvasElement, maxPx = 0, background?: string) {
  const s = maxPx ? Math.min(1, maxPx / Math.max(bmp.width, bmp.height)) : 1
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * s))
  c.height = Math.max(1, Math.round(bmp.height * s))
  const g = c.getContext('2d')!
  if (background) { g.fillStyle = background; g.fillRect(0, 0, c.width, c.height) }
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, c.width, c.height)
  return c
}

export async function imageToJpegBytes(file: File, maxPx = 0, quality = 0.92) {
  const bmp = await decodeImage(file)
  const c = bitmapToCanvas(bmp, maxPx, '#ffffff')
  bmp.close()
  return { bytes: new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', quality)).arrayBuffer()), width: c.width, height: c.height }
}

export function canvasImageData(c: HTMLCanvasElement) {
  return c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
}

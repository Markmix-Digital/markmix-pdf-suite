// Classic photo fixes (fast, no download) plus AI super-resolution (ESRGAN, ~1 MB model, self-hosted).

function ctx(c: HTMLCanvasElement) { return c.getContext('2d', { willReadFrequently: true })! }

export function blurred(src: HTMLCanvasElement, radius: number) {
  const c = document.createElement('canvas')
  c.width = src.width; c.height = src.height
  const g = c.getContext('2d')!
  g.filter = `blur(${radius}px)`
  g.drawImage(src, 0, 0)
  return c
}

/** Stretch each colour channel so the darkest/brightest 0.5% reach black/white. Fixes dull, dark or tinted photos. */
export function autoLevels(c: HTMLCanvasElement, strength = 1) {
  const g = ctx(c)
  const im = g.getImageData(0, 0, c.width, c.height)
  const d = im.data, n = d.length / 4
  const lut: Uint8ClampedArray[] = []
  for (let ch = 0; ch < 3; ch++) {
    const hist = new Uint32Array(256)
    for (let i = ch; i < d.length; i += 4) hist[d[i]]++
    const clip = n * 0.005
    let lo = 0, hi = 255, acc = 0
    while (lo < 255 && (acc += hist[lo]) < clip) lo++
    acc = 0
    while (hi > 0 && (acc += hist[hi]) < clip) hi--
    if (hi - lo < 20) { lo = 0; hi = 255 }
    const t = new Uint8ClampedArray(256)
    for (let v = 0; v < 256; v++) {
      const stretched = ((v - lo) * 255) / (hi - lo)
      t[v] = v + (stretched - v) * strength
    }
    lut.push(t)
  }
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[0][d[i]]; d[i + 1] = lut[1][d[i + 1]]; d[i + 2] = lut[2][d[i + 2]] }
  g.putImageData(im, 0, 0)
}

/** Gentle contrast curve and colour boost. */
export function vibrance(c: HTMLCanvasElement, amount = 0.25, contrast = 0.08) {
  const g = ctx(c)
  const im = g.getImageData(0, 0, c.width, c.height)
  const d = im.data
  const curve = new Uint8ClampedArray(256)
  for (let v = 0; v < 256; v++) { const x = v / 255; curve[v] = 255 * (x + contrast * (x - 0.5) * (1 - Math.abs(2 * x - 1)) * 2) }
  for (let i = 0; i < d.length; i += 4) {
    const r = curve[d[i]], gg = curve[d[i + 1]], b = curve[d[i + 2]]
    const max = Math.max(r, gg, b), avg = (r + gg + b) / 3
    const k = amount * (1 - (max - Math.min(r, gg, b)) / 255) // boost dull colours more than strong ones
    d[i] = r + (r - avg) * k; d[i + 1] = gg + (gg - avg) * k; d[i + 2] = b + (b - avg) * k
  }
  g.putImageData(im, 0, 0)
}

/** Smooth flat areas (noise, grain, compression blocks) while keeping edges sharp. */
export function denoise(c: HTMLCanvasElement, strength = 1) {
  const soft = ctx(blurred(c, 1.4)).getImageData(0, 0, c.width, c.height).data
  const g = ctx(c)
  const im = g.getImageData(0, 0, c.width, c.height)
  const d = im.data
  const thr = 18 * strength
  for (let i = 0; i < d.length; i += 4) {
    const diff = (Math.abs(d[i] - soft[i]) + Math.abs(d[i + 1] - soft[i + 1]) + Math.abs(d[i + 2] - soft[i + 2])) / 3
    const w = Math.max(0, 1 - diff / thr) * 0.85 // 1 = flat area → take the smooth pixel
    d[i] += (soft[i] - d[i]) * w; d[i + 1] += (soft[i + 1] - d[i + 1]) * w; d[i + 2] += (soft[i + 2] - d[i + 2]) * w
  }
  g.putImageData(im, 0, 0)
}

/** Unsharp mask: makes soft photos crisper. */
export function sharpen(c: HTMLCanvasElement, amount = 0.8, radius = 1.2) {
  const soft = ctx(blurred(c, radius)).getImageData(0, 0, c.width, c.height).data
  const g = ctx(c)
  const im = g.getImageData(0, 0, c.width, c.height)
  const d = im.data
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const diff = d[i + k] - soft[i + k]
      if (Math.abs(diff) > 2) d[i + k] = d[i + k] + diff * amount
    }
  }
  g.putImageData(im, 0, 0)
}

export async function upscaleAI(c: HTMLCanvasElement, scale: 2 | 4, onProgress: (v: number) => void): Promise<HTMLCanvasElement> {
  const [{ default: Upscaler }, tf] = await Promise.all([import('upscaler'), import('@tensorflow/tfjs')])
  await tf.ready()
  const def = scale === 2 ? (await import('@upscalerjs/esrgan-slim/2x')).default : (await import('@upscalerjs/esrgan-slim/4x')).default
  const model = { ...(def as any), path: `/engines/esrgan-slim/x${scale}/model.json` }
  delete model.name; delete model.version
  const up = new Upscaler({ model })
  try {
    const src = await up.upscale(c, {
      output: 'tensor',
      patchSize: 64,
      padding: 4,
      progress: (p: number) => onProgress(p)
    }) as any
    const [h, w] = src.shape
    const out = document.createElement('canvas')
    out.width = w; out.height = h
    const clipped = tf.tidy(() => (src as any).clipByValue(0, 255).cast('int32'))
    await tf.browser.toPixels(clipped as any, out)
    clipped.dispose(); src.dispose()
    return out
  } finally {
    await up.dispose()
  }
}

export function resizeTo(src: HTMLCanvasElement, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, w, h)
  return c
}

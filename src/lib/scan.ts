// Document scanning in plain JavaScript (no big library): find the page, straighten it, clean it.
export type Pt = [number, number]

/** Guess the page corners (TL, TR, BR, BL) as fractions of the image. */
export function detectCorners(src: HTMLCanvasElement): Pt[] {
  const S = 320
  const k = S / Math.max(src.width, src.height)
  const w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.filter = 'blur(2px)'; g.drawImage(src, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data
  const gray = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0
  // Otsu threshold: paper is usually the brighter part.
  const hist = new Uint32Array(256); gray.forEach(v => hist[v]++)
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sB = 0, wB = 0, best = 0, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = w * h - wB; if (!wF) break
    sB += t * hist[t]
    const mB = sB / wB, mF = (sum - sB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; thr = t }
  }
  // Largest bright connected area.
  const label = new Int32Array(w * h).fill(-1)
  let bestSize = 0, bestId = -1, id = 0
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (gray[i] <= thr || label[i] >= 0) continue
    let size = 0; stack.push(i); label[i] = id
    while (stack.length) {
      const p = stack.pop()!; size++
      const x = p % w, y = (p / w) | 0
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && label[q] < 0 && gray[q] > thr) { label[q] = id; stack.push(q) }
      }
    }
    if (size > bestSize) { bestSize = size; bestId = id }
    id++
  }
  const fallback: Pt[] = [[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]]
  if (bestId < 0 || bestSize < w * h * 0.15 || bestSize > w * h * 0.985) return fallback
  let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity]
  for (let i = 0; i < w * h; i++) {
    if (label[i] !== bestId) continue
    const x = i % w, y = (i / w) | 0
    if (x + y < tl[2]) tl = [x, y, x + y]
    if (x + y > br[2]) br = [x, y, x + y]
    if (x - y > tr[2]) tr = [x, y, x - y]
    if (x - y < bl[2]) bl = [x, y, x - y]
  }
  return [tl, tr, br, bl].map(([x, y]) => [x / w, y / h] as Pt)
}

/** Solve the 3×3 homography that maps the unit square's corners to the quad. */
function homography(q: Pt[]): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3
  const den = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / den
  const h = (dx1 * sy - sx * dy1) / den
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1]
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Straighten the page inside `corners` (pixel coordinates) into a flat rectangle. */
export function warp(src: HTMLCanvasElement, corners: Pt[], maxSide = 2200): HTMLCanvasElement {
  const [tl, tr, br, bl] = corners
  let W = (dist(tl, tr) + dist(bl, br)) / 2, H = (dist(tl, bl) + dist(tr, br)) / 2
  const s = Math.min(1, maxSide / Math.max(W, H)); W = Math.round(W * s); H = Math.round(H * s)
  const sd = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, src.width, src.height)
  const out = document.createElement('canvas'); out.width = W; out.height = H
  const og = out.getContext('2d')!
  const od = og.createImageData(W, H)
  const [a, b, c, d, e, f, g, h] = homography([tl, tr, br, bl])
  const sw = src.width, sh = src.height, S = sd.data, O = od.data
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      const z = g * u + h * v + 1
      const px = (a * u + b * v + c) / z, py = (d * u + e * v + f) / z
      const x0 = Math.max(0, Math.min(sw - 2, px | 0)), y0 = Math.max(0, Math.min(sh - 2, py | 0))
      const fx = Math.min(1, Math.max(0, px - x0)), fy = Math.min(1, Math.max(0, py - y0))
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4
      const o = (y * W + x) * 4
      for (let k = 0; k < 3; k++) {
        const top = S[i00 + k] + (S[i10 + k] - S[i00 + k]) * fx
        const bot = S[i01 + k] + (S[i11 + k] - S[i01 + k]) * fx
        O[o + k] = top + (bot - top) * fy
      }
      O[o + 3] = 255
    }
  }
  og.putImageData(od, 0, 0)
  return out
}

export type ScanFilter = 'original' | 'clean' | 'bw' | 'gray'

/** Remove shadows and make the paper white. */
export function applyFilter(c: HTMLCanvasElement, filter: ScanFilter) {
  if (filter === 'original') return
  const g = c.getContext('2d', { willReadFrequently: true })!
  const im = g.getImageData(0, 0, c.width, c.height)
  const d = im.data
  if (filter === 'gray') {
    for (let i = 0; i < d.length; i += 4) { const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; d[i] = d[i + 1] = d[i + 2] = y }
    g.putImageData(im, 0, 0); return
  }
  // Estimate the paper's lighting with a big blur at low resolution.
  const q = document.createElement('canvas')
  q.width = Math.max(8, c.width >> 3); q.height = Math.max(8, c.height >> 3)
  const qg = q.getContext('2d')!
  qg.filter = `blur(${Math.max(4, q.width / 25)}px)`
  qg.drawImage(c, 0, 0, q.width, q.height)
  const bgC = document.createElement('canvas'); bgC.width = c.width; bgC.height = c.height
  const bgG = bgC.getContext('2d', { willReadFrequently: true })!
  bgG.imageSmoothingQuality = 'high'; bgG.drawImage(q, 0, 0, c.width, c.height)
  const bg = bgG.getImageData(0, 0, c.width, c.height).data
  for (let i = 0; i < d.length; i += 4) {
    const L = Math.max(30, bg[i] * 0.299 + bg[i + 1] * 0.587 + bg[i + 2] * 0.114)
    if (filter === 'bw') {
      const y = ((d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / L) * 255
      const v = y > 200 ? 255 : y < 120 ? 0 : ((y - 120) / 80) * 255
      d[i] = d[i + 1] = d[i + 2] = v
    } else {
      for (let k = 0; k < 3; k++) {
        let v = (d[i + k] / L) * 255
        v = v > 235 ? 255 : (v - 20) * 1.12 // whiten paper, deepen ink
        d[i + k] = v
      }
    }
  }
  g.putImageData(im, 0, 0)
}

export function rotate90(c: HTMLCanvasElement) {
  const o = document.createElement('canvas'); o.width = c.height; o.height = c.width
  const g = o.getContext('2d')!; g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0)
  return o
}

/// <reference lib="webworker" />
// Heavy pixel work runs here, in the background, so the page never freezes while a photo is processed.
// Everything works on raw RGBA bytes; no canvas is needed (works in every browser).

type Img = { data: Uint8ClampedArray; width: number; height: number }
export type EnhanceOpts = { light: boolean; noise: boolean; sharp: boolean; clarity: boolean; strength: number }
export type Pt = [number, number]
export type ScanFilter = 'original' | 'clean' | 'bw' | 'gray'

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** Fast blur of one channel (three box blurs ≈ a Gaussian blur). */
function blur1(src: Float32Array, w: number, h: number, r: number): Float32Array {
  r = Math.max(1, Math.round(r))
  let a = Float32Array.from(src), b = new Float32Array(src.length)
  for (let pass = 0; pass < 3; pass++) {
    // horizontal
    for (let y = 0; y < h; y++) {
      const row = y * w
      let acc = 0
      for (let x = -r; x <= r; x++) acc += a[row + Math.min(w - 1, Math.max(0, x))]
      for (let x = 0; x < w; x++) {
        b[row + x] = acc / (2 * r + 1)
        acc += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)]
      }
    }
    // vertical
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x]
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc / (2 * r + 1)
        acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]
      }
    }
  }
  return a
}

function luma(d: Uint8ClampedArray, n: number) {
  const L = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 4) L[i] = d[j] * 0.299 + d[j + 1] * 0.587 + d[j + 2] * 0.114
  return L
}

/** Quick, visible photo fixes: colour cast, dull/dark exposure, haze, noise and softness. */
function enhance(img: Img, o: EnhanceOpts): Img {
  const { width: w, height: h } = img
  const d = img.data, n = w * h, s = o.strength
  if (o.noise) {
    // Edge-preserving smoothing: flat areas take the smooth value, edges stay sharp.
    for (let c = 0; c < 3; c++) {
      const ch = new Float32Array(n)
      for (let i = 0; i < n; i++) ch[i] = d[i * 4 + c]
      const sm = blur1(ch, w, h, 1)
      const thr = 16 * s
      for (let i = 0; i < n; i++) {
        const diff = Math.abs(ch[i] - sm[i])
        const k = Math.max(0, 1 - diff / thr) * 0.85
        d[i * 4 + c] = ch[i] + (sm[i] - ch[i]) * k
      }
    }
  }
  if (o.light) {
    // 1. Remove colour casts, judged only from near-neutral areas (walls, paper, clothes, sky haze),
    //    so naturally colourful photos (sunsets, orange walls, kente) are left alone.
    let sr = 0, sg = 0, sb = 0, cnt = 0, total = 0
    for (let j = 0; j < d.length; j += 16) {
      const r = d[j], g = d[j + 1], b = d[j + 2]
      const max = Math.max(r, g, b), min = Math.min(r, g, b)
      total++
      if (max > 40 && max < 245 && (max - min) / max < 0.22) { sr += r; sg += g; sb += b; cnt++ }
    }
    if (cnt > total * 0.06) {
      const m = (sr + sg + sb) / 3 / cnt
      const kr = 1 + (m / (sr / cnt) - 1) * 0.5, kg = 1 + (m / (sg / cnt) - 1) * 0.5, kb = 1 + (m / (sb / cnt) - 1) * 0.5
      if (Math.max(kr, kg, kb) / Math.min(kr, kg, kb) < 1.35) {
        for (let j = 0; j < d.length; j += 4) { d[j] = clamp(d[j] * kr); d[j + 1] = clamp(d[j + 1] * kg); d[j + 2] = clamp(d[j + 2] * kb) }
      }
    }
    // 2. Stretch the range so the darkest/brightest 0.4% reach black/white, then lift dark photos.
    const hist = new Uint32Array(256)
    const L = luma(d, n)
    for (let i = 0; i < n; i++) hist[L[i] | 0]++
    const clip = n * 0.004
    let lo = 0, hi = 255, acc = 0
    while (lo < 254 && (acc += hist[lo]) < clip) lo++
    acc = 0
    while (hi > 1 && (acc += hist[hi]) < clip) hi--
    if (hi - lo < 30) { lo = 0; hi = 255 }
    let mean = 0
    for (let i = 0; i < n; i++) mean += L[i]
    mean = ((mean / n - lo) / (hi - lo)) * 255
    const gamma = mean < 105 ? Math.max(0.62, Math.log(0.45) / Math.log(Math.max(0.05, mean / 255))) : mean > 170 ? Math.min(1.25, Math.log(0.5) / Math.log(mean / 255)) : 1
    const lut = new Uint8ClampedArray(256)
    for (let v = 0; v < 256; v++) {
      let x = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
      x = Math.pow(x, gamma)
      x = x + 0.08 * s * (x - 0.5) * (1 - Math.abs(2 * x - 1)) * 2 // gentle S-curve
      lut[v] = clamp(x * 255)
    }
    for (let j = 0; j < d.length; j += 4) { d[j] = lut[d[j]]; d[j + 1] = lut[d[j + 1]]; d[j + 2] = lut[d[j + 2]] }
    // 3. Vibrance: boost dull colours more than strong ones.
    for (let j = 0; j < d.length; j += 4) {
      const r = d[j], g = d[j + 1], b = d[j + 2]
      const max = Math.max(r, g, b), min = Math.min(r, g, b), avg = (r + g + b) / 3
      const k = 0.22 * s * (1 - (max - min) / 255)
      d[j] = clamp(r + (r - avg) * k); d[j + 1] = clamp(g + (g - avg) * k); d[j + 2] = clamp(b + (b - avg) * k)
    }
  }
  if (o.clarity || o.sharp) {
    // Work on brightness only, so colours don't fringe.
    const L = luma(d, n)
    const out = Float32Array.from(L)
    if (o.clarity) {
      // Local contrast: brings out detail in hazy or flat photos.
      const big = blur1(L, w, h, Math.max(4, Math.min(w, h) / 40))
      for (let i = 0; i < n; i++) out[i] += (L[i] - big[i]) * 0.35 * s
    }
    if (o.sharp) {
      const small = blur1(L, w, h, 1)
      for (let i = 0; i < n; i++) { const diff = L[i] - small[i]; if (Math.abs(diff) > 1.5) out[i] += diff * 0.9 * s }
    }
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const delta = out[i] - L[i]
      d[j] = clamp(d[j] + delta); d[j + 1] = clamp(d[j + 1] + delta); d[j + 2] = clamp(d[j + 2] + delta)
    }
  }
  return img
}

// ---------- Document scanner ----------

/** Guess the page corners (TL, TR, BR, BL) as fractions of the image. */
function detectCorners(img: Img): Pt[] {
  const S = 320
  const k = S / Math.max(img.width, img.height)
  const w = Math.max(8, Math.round(img.width * k)), h = Math.max(8, Math.round(img.height * k))
  // Downscale by averaging.
  const g = new Float32Array(w * h)
  const sx = img.width / w, sy = img.height / h
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ox = Math.min(img.width - 1, Math.floor((x + 0.5) * sx)), oy = Math.min(img.height - 1, Math.floor((y + 0.5) * sy))
    const j = (oy * img.width + ox) * 4
    g[y * w + x] = img.data[j] * 0.299 + img.data[j + 1] * 0.587 + img.data[j + 2] * 0.114
  }
  const gray = blur1(g, w, h, 1)
  const hist = new Uint32Array(256)
  for (let i = 0; i < w * h; i++) hist[gray[i] | 0]++
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sB = 0, wB = 0, best = 0, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = w * h - wB; if (!wF) break
    sB += t * hist[t]
    const between = wB * wF * (sB / wB - (sum - sB) / wF) ** 2
    if (between > best) { best = between; thr = t }
  }
  const label = new Int32Array(w * h).fill(-1)
  let bestSize = 0, bestId = -1, id = 0
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    if (gray[i] <= thr || label[i] >= 0) continue
    let size = 0; stack.push(i); label[i] = id
    while (stack.length) {
      const p = stack.pop()!; size++
      const x = p % w, y = (p / w) | 0
      if (x > 0 && label[p - 1] < 0 && gray[p - 1] > thr) { label[p - 1] = id; stack.push(p - 1) }
      if (x < w - 1 && label[p + 1] < 0 && gray[p + 1] > thr) { label[p + 1] = id; stack.push(p + 1) }
      if (y > 0 && label[p - w] < 0 && gray[p - w] > thr) { label[p - w] = id; stack.push(p - w) }
      if (y < h - 1 && label[p + w] < 0 && gray[p + w] > thr) { label[p + w] = id; stack.push(p + w) }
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

/** Straighten the page inside `corners` (fractions of the image) into a flat rectangle. */
function warp(img: Img, cornersFrac: Pt[], maxSide: number): Img {
  const corners = cornersFrac.map(([x, y]) => [x * img.width, y * img.height] as Pt)
  const [tl, tr, br, bl] = corners
  let W = (dist(tl, tr) + dist(bl, br)) / 2, H = (dist(tl, bl) + dist(tr, br)) / 2
  const s = Math.min(1, maxSide / Math.max(W, H)); W = Math.max(2, Math.round(W * s)); H = Math.max(2, Math.round(H * s))
  const S = img.data, sw = img.width, sh = img.height
  const O = new Uint8ClampedArray(W * H * 4)
  const [a, b, c, d, e, f, g, hh] = homography([tl, tr, br, bl])
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1)
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1)
      const z = g * u + hh * v + 1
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
  return { data: O, width: W, height: H }
}

/** Remove shadows and make the paper white. */
function scanFilter(img: Img, filter: ScanFilter): Img {
  if (filter === 'original') return img
  const d = img.data, n = img.width * img.height
  const L = luma(d, n)
  if (filter === 'gray') {
    for (let i = 0, j = 0; i < n; i++, j += 4) d[j] = d[j + 1] = d[j + 2] = L[i]
    return img
  }
  // The paper's lighting: a very wide blur of the brightness.
  const bg = blur1(L, img.width, img.height, Math.max(8, Math.min(img.width, img.height) / 18))
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const B = Math.max(30, bg[i])
    if (filter === 'bw') {
      const y = (L[i] / B) * 255
      d[j] = d[j + 1] = d[j + 2] = y > 200 ? 255 : y < 120 ? 0 : ((y - 120) / 80) * 255
    } else {
      for (let k = 0; k < 3; k++) {
        const v = (d[j + k] / B) * 255
        d[j + k] = v > 235 ? 255 : (v - 20) * 1.12
      }
    }
  }
  return img
}

function rotate90(img: Img): Img {
  const { width: w, height: h, data } = img
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, t = (x * h + (h - 1 - y)) * 4
    out[t] = data[s]; out[t + 1] = data[s + 1]; out[t + 2] = data[s + 2]; out[t + 3] = data[s + 3]
  }
  return { data: out, width: h, height: w }
}

const ops: Record<string, (...a: any[]) => any> = { enhance, detectCorners, warp, scanFilter, rotate90 }

self.onmessage = (e: MessageEvent<{ id: number; op: string; args: any[] }>) => {
  const { id, op, args } = e.data
  try {
    const result = ops[op](...args)
    const transfer = result && result.data instanceof Uint8ClampedArray ? [result.data.buffer] : []
    ;(self as unknown as Worker).postMessage({ id, result }, transfer)
  } catch (err: any) {
    ;(self as unknown as Worker).postMessage({ id, error: err?.message || String(err) })
  }
}

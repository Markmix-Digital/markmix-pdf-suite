import { degrees, type PDFEmbeddedPage, type PDFPage } from '@cantoo/pdf-lib'

export const PAPER = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
  Legal: [612, 1008]
} as const
export type Paper = keyof typeof PAPER

export const mm = (v: number) => (v * 72) / 25.4

/**
 * Draw an embedded page so it fits (keeping its shape) and is centred inside a box,
 * honouring the source page's /Rotate value.
 */
export function drawFitted(target: PDFPage, emb: PDFEmbeddedPage, srcRotation: number, box: { x: number; y: number; w: number; h: number }) {
  const r = ((srcRotation % 360) + 360) % 360
  const w = emb.width, h = emb.height
  const dw = r === 90 || r === 270 ? h : w
  const dh = r === 90 || r === 270 ? w : h
  const s = Math.min(box.w / dw, box.h / dh)
  const x0 = box.x + (box.w - dw * s) / 2
  const y0 = box.y + (box.h - dh * s) / 2
  let x = x0, y = y0, rot = 0
  if (r === 90) { y = y0 + w * s; rot = -90 }
  else if (r === 180) { x = x0 + w * s; y = y0 + h * s; rot = 180 }
  else if (r === 270) { x = x0 + h * s; rot = 90 }
  target.drawPage(emb, { x, y, xScale: s, yScale: s, rotate: degrees(rot) })
}

/** Page size as displayed (after /Rotate). */
export function displaySize(page: PDFPage) {
  const { width, height } = page.getSize()
  const r = ((page.getRotation().angle % 360) + 360) % 360
  return r === 90 || r === 270 ? { width: height, height: width } : { width, height }
}

export function hexToRgb01(hex: string) {
  const m = hex.replace('#', '').match(/.{2}/g) ?? ['00', '00', '00']
  const [r, g, b] = m.map(x => parseInt(x, 16) / 255)
  return { r, g, b }
}

/**
 * Convert a point measured on the page as people see it (origin bottom-left, after /Rotate)
 * into the page's own coordinates, plus the rotation text/images need to appear upright.
 */
export function toMedia(page: PDFPage, xd: number, yd: number) {
  const box = page.getMediaBox()
  const W = box.width, H = box.height
  const r = ((page.getRotation().angle % 360) + 360) % 360
  let x = xd, y = yd, rotate = 0
  if (r === 90) { x = W - yd; y = xd; rotate = 90 }
  else if (r === 180) { x = W - xd; y = H - yd; rotate = 180 }
  else if (r === 270) { x = yd; y = H - xd; rotate = 270 }
  return { x: x + box.x, y: y + box.y, rotate }
}

import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from '@cantoo/pdf-lib'
import type { EditorItem } from '../components/PageEditor'
import { displaySize, hexToRgb01, toMedia } from './pdfdraw'

export type EditData =
  | { kind: 'text'; text: string; size: number; color: string; bold?: boolean }
  | { kind: 'image'; png: string }
  | { kind: 'rect'; stroke: string; fill: string | null; width: number }
  | { kind: 'ellipse'; stroke: string; fill: string | null; width: number }
  | { kind: 'highlight'; color: string }
  | { kind: 'whiteout' }
  | { kind: 'draw'; points: [number, number][]; color: string; width: number }
  | { kind: 'redact' }
  | { kind: 'field'; field: 'text' | 'checkbox'; name: string }

export const TEXT_FONT = 'Helvetica, Arial, sans-serif'
export const LINE = 1.2

/** Measure text the way it will look in the PDF, in points. */
export function measureText(text: string, size: number, bold = false) {
  const g = document.createElement('canvas').getContext('2d')!
  g.font = `${bold ? 'bold ' : ''}${size}px ${TEXT_FONT}`
  const lines = text.split('\n')
  return { w: Math.max(...lines.map(l => g.measureText(l || ' ').width)) + 2, h: lines.length * size * LINE }
}

const color = (hex: string) => { const c = hexToRgb01(hex); return rgb(c.r, c.g, c.b) }
const dataUrlBytes = (u: string) => Uint8Array.from(atob(u.split(',')[1]), c => c.charCodeAt(0))

export async function applyItems(doc: PDFDocument, items: EditorItem<EditData>[]) {
  let fonts: { regular: PDFFont; bold: PDFFont } | null = null
  const getFonts = async () => (fonts ??= { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) })
  const images = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>()
  const pages = doc.getPages()
  const form = items.some(i => i.data.kind === 'field') ? doc.getForm() : null

  for (const it of items) {
    const pg: PDFPage = pages[it.page]
    const { width: W, height: H } = displaySize(pg)
    const left = it.x * W, top = it.y * H, w = it.w * W, h = it.h * H, bottom = H - top - h
    const at = (xd: number, yd: number) => toMedia(pg, xd, yd)
    const o = at(left, bottom)
    const rot = degrees(o.rotate)
    const d = it.data
    switch (d.kind) {
      case 'text': {
        const f = await getFonts()
        const font = d.bold ? f.bold : f.regular
        d.text.split('\n').forEach((line, i) => {
          const p = at(left + 1, H - top - d.size * 0.86 - i * d.size * LINE)
          // Standard PDF fonts only cover Western characters; replace anything else.
          const safe = [...line].map(ch => { try { font.encodeText(ch); return ch } catch { return '?' } }).join('')
          pg.drawText(safe, { x: p.x, y: p.y, size: d.size, font, color: color(d.color), rotate: degrees(p.rotate) })
        })
        break
      }
      case 'image': {
        let img = images.get(d.png)
        if (!img) { img = await doc.embedPng(dataUrlBytes(d.png)); images.set(d.png, img) }
        pg.drawImage(img, { x: o.x, y: o.y, width: w, height: h, rotate: rot })
        break
      }
      case 'rect':
        pg.drawRectangle({ x: o.x, y: o.y, width: w, height: h, rotate: rot, borderColor: color(d.stroke), borderWidth: d.width, color: d.fill ? color(d.fill) : undefined })
        break
      case 'ellipse': {
        const c = at(left + w / 2, bottom + h / 2)
        const sw = o.rotate % 180 ? h / 2 : w / 2, sh = o.rotate % 180 ? w / 2 : h / 2
        pg.drawEllipse({ x: c.x, y: c.y, xScale: sw, yScale: sh, borderColor: color(d.stroke), borderWidth: d.width, color: d.fill ? color(d.fill) : undefined })
        break
      }
      case 'highlight':
        pg.drawRectangle({ x: o.x, y: o.y, width: w, height: h, rotate: rot, color: color(d.color), opacity: 0.35, blendMode: 'Multiply' as any })
        break
      case 'whiteout':
        pg.drawRectangle({ x: o.x, y: o.y, width: w, height: h, rotate: rot, color: rgb(1, 1, 1) })
        break
      case 'redact':
        pg.drawRectangle({ x: o.x, y: o.y, width: w, height: h, rotate: rot, color: rgb(0, 0, 0) })
        break
      case 'draw': {
        const pts = d.points.map(([px, py]) => `${(px * w).toFixed(2)} ${(py * h).toFixed(2)}`)
        const tl = at(left, H - top)
        pg.drawSvgPath(`M ${pts.join(' L ')}`, { x: tl.x, y: tl.y, rotate: degrees(tl.rotate), borderColor: color(d.color), borderWidth: d.width, borderLineCap: 1 as any })
        break
      }
      case 'field': {
        const name = uniqueName(form!, d.name)
        if (d.field === 'text') {
          const f = form!.createTextField(name)
          f.addToPage(pg, { x: o.x, y: o.y, width: o.rotate % 180 ? h : w, height: o.rotate % 180 ? w : h, rotate: rot, borderColor: rgb(0.55, 0.55, 0.7), borderWidth: 0.8 })
        } else {
          const f = form!.createCheckBox(name)
          f.addToPage(pg, { x: o.x, y: o.y, width: w, height: h, rotate: rot, borderColor: rgb(0.3, 0.3, 0.4), borderWidth: 1 })
        }
        break
      }
    }
  }
}

function uniqueName(form: ReturnType<PDFDocument['getForm']>, base: string) {
  const taken = new Set(form.getFields().map(f => f.getName()))
  let n = base.replace(/[.]/g, '_') || 'field', i = 2
  while (taken.has(n)) n = `${base}_${i++}`
  return n
}

// Office → PDF, "light engine": everything runs in the browser with small open-source libraries.
// Simple and normal documents convert well; complex layouts may differ slightly from Office.
import { PDFDocument, StandardFonts, rgb, type PDFFont } from '@cantoo/pdf-lib'
import { pagesToPdf, stageElement } from './domToPdf'
import { PAPER } from './pdfdraw'

const toPx = (v: string, fallback: number) => {
  const n = parseFloat(v)
  if (!n) return fallback
  return v.endsWith('pt') ? n / 0.75 : v.endsWith('in') ? n * 96 : v.endsWith('cm') ? (n * 96) / 2.54 : v.endsWith('mm') ? (n * 96) / 25.4 : n
}

export async function docxToPdf(file: Blob, onProgress: (v: number, l?: string) => void): Promise<Uint8Array> {
  const { renderAsync } = await import('docx-preview')
  const stage = stageElement()
  try {
    onProgress(0.05, 'Reading document…')
    await renderAsync(file, stage, undefined, { inWrapper: false, breakPages: true, renderHeaders: true, renderFooters: true, useBase64URL: true, ignoreLastRenderedPageBreak: true, experimental: true })
    const sections = Array.from(stage.querySelectorAll<HTMLElement>('section.docx'))
    if (!sections.length) throw new Error('This Word file could not be read.')
    return await pagesToPdf(sections, el => toPx(el.style.minHeight, el.offsetWidth * 1.414), v => onProgress(0.1 + v * 0.9, 'Creating PDF pages…'))
  } finally { stage.remove() }
}

// ---------- Excel ----------
type XCell = { text: string; bold: boolean; italic: boolean; size: number; color?: string; fill?: string; align: 'left' | 'center' | 'right'; border: boolean }

const argb = (c?: { argb?: string }) => c?.argb && c.argb.length === 8 ? `#${c.argb.slice(2)}` : undefined
const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }

export async function xlsxToPdf(file: Blob, onProgress: (v: number, l?: string) => void, opts: { gridlines: boolean }) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const doc = await PDFDocument.create()
  const fonts: Record<string, PDFFont> = {
    r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold),
    i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique)
  }
  const safe = (f: PDFFont, s: string) => [...s].map(ch => { try { f.encodeText(ch); return ch } catch { return '?' } }).join('')
  const sheets = wb.worksheets.filter(ws => ws.state !== 'hidden' && ws.actualRowCount > 0)
  if (!sheets.length) throw new Error('This spreadsheet is empty.')
  sheets.forEach((ws, si) => {
    onProgress(si / sheets.length, `Sheet “${ws.name}”…`)
    const maxCol = ws.actualColumnCount || ws.columnCount, maxRow = ws.actualRowCount ? ws.rowCount : 0
    const colW = Array.from({ length: maxCol }, (_, c) => Math.max(18, ((ws.getColumn(c + 1).width ?? 9) * 7 + 5) * 0.75))
    const totalW = colW.reduce((a, b) => a + b, 0)
    const landscape = totalW > PAPER.A4[0] - 60
    const [PW, PH] = landscape ? [PAPER.A4[1], PAPER.A4[0]] : PAPER.A4
    const M = 28
    const scale = Math.min(1, (PW - 2 * M) / totalW)
    let page = doc.addPage([PW, PH])
    page.drawText(safe(fonts.b, ws.name), { x: M, y: PH - M + 10, size: 8, font: fonts.b, color: rgb(0.45, 0.45, 0.5) })
    let y = PH - M - 4
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r)
      if (row.hidden) continue
      const h = Math.max(10, (row.height ?? 15) * scale)
      if (y - h < M) { page = doc.addPage([PW, PH]); y = PH - M }
      let x = M
      for (let c = 1; c <= maxCol; c++) {
        const w = colW[c - 1] * scale
        const cell = row.getCell(c)
        const st = cell.style ?? {}
        const xc: XCell = {
          text: cell.text ?? '', bold: !!st.font?.bold, italic: !!st.font?.italic, size: (st.font?.size ?? 11) * scale,
          color: argb(st.font?.color as any), fill: (st.fill as any)?.type === 'pattern' && (st.fill as any).pattern === 'solid' ? argb((st.fill as any).fgColor) : undefined,
          align: (st.alignment?.horizontal as any) === 'center' ? 'center' : st.alignment?.horizontal === 'right' || (typeof cell.value === 'number' && !st.alignment?.horizontal) ? 'right' : 'left',
          border: !!(st.border && (st.border.top || st.border.bottom || st.border.left || st.border.right))
        }
        if (xc.fill) page.drawRectangle({ x, y: y - h, width: w, height: h, color: hex(xc.fill) })
        if (opts.gridlines || xc.border) page.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: rgb(0.78, 0.78, 0.82), borderWidth: 0.4 })
        if (xc.text) {
          const f = fonts[xc.bold && xc.italic ? 'bi' : xc.bold ? 'b' : xc.italic ? 'i' : 'r']
          let t = safe(f, xc.text.replace(/\s+/g, ' '))
          const size = Math.max(4, Math.min(xc.size, h * 0.8))
          while (t.length > 1 && f.widthOfTextAtSize(t, size) > w - 3) t = t.slice(0, -1)
          const tw = f.widthOfTextAtSize(t, size)
          const tx = xc.align === 'center' ? x + (w - tw) / 2 : xc.align === 'right' ? x + w - tw - 2 : x + 2
          page.drawText(t, { x: tx, y: y - h / 2 - size * 0.35, size, font: f, color: xc.color ? hex(xc.color) : rgb(0, 0, 0) })
        }
        x += w
      }
      y -= h
    }
  })
  onProgress(1)
  return doc.save()
}

// ---------- PowerPoint ----------
const EMU = 12700 // EMU per point

type Ctx = { zip: any; slidePath: string; rels: Record<string, string> }

async function readXml(zip: any, path: string) {
  const f = zip.file(path)
  return f ? new DOMParser().parseFromString(await f.async('text'), 'application/xml') : null
}
async function readRels(zip: any, partPath: string) {
  const dir = partPath.slice(0, partPath.lastIndexOf('/'))
  const name = partPath.slice(partPath.lastIndexOf('/') + 1)
  const x = await readXml(zip, `${dir}/_rels/${name}.rels`)
  const out: Record<string, string> = {}
  x?.querySelectorAll('Relationship').forEach(r => { out[r.getAttribute('Id')!] = resolve(dir, r.getAttribute('Target')!) })
  return out
}
function resolve(dir: string, target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = dir.split('/')
  for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg) }
  return parts.join('/')
}
const kids = (el: Element | null | undefined, name: string) => el ? Array.from(el.children).filter(c => c.localName === name) : []
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0]
const deep = (el: Element | null | undefined, name: string) => el ? Array.from(el.getElementsByTagNameNS('*', name)) : []

function colorOf(el: Element | undefined, theme: Record<string, string>): string | undefined {
  if (!el) return
  const srgb = kid(el, 'srgbClr'); if (srgb) return '#' + srgb.getAttribute('val')
  const sch = kid(el, 'schemeClr'); if (sch) { const v = sch.getAttribute('val')!; return theme[v === 'tx1' ? 'dk1' : v === 'bg1' ? 'lt1' : v === 'tx2' ? 'dk2' : v === 'bg2' ? 'lt2' : v] }
  const sys = kid(el, 'sysClr'); if (sys) return '#' + (sys.getAttribute('lastClr') ?? '000000')
}

function xfrmOf(sp: Element) {
  const x = deep(sp, 'xfrm')[0]
  const off = kid(x, 'off'), ext = kid(x, 'ext')
  if (!off || !ext) return null
  return { x: +off.getAttribute('x')! / EMU, y: +off.getAttribute('y')! / EMU, w: +ext.getAttribute('cx')! / EMU, h: +ext.getAttribute('cy')! / EMU }
}
const phKey = (sp: Element) => { const ph = deep(sp, 'ph')[0]; return ph ? `${ph.getAttribute('type') ?? 'body'}|${ph.getAttribute('idx') ?? ''}` : null }

export async function pptxToPdf(file: Blob, onProgress: (v: number, l?: string) => void) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const pres = await readXml(zip, 'ppt/presentation.xml')
  if (!pres) throw new Error('This PowerPoint file could not be read.')
  const sz = deep(pres.documentElement, 'sldSz')[0]
  const SW = +(sz?.getAttribute('cx') ?? 9144000) / EMU, SH = +(sz?.getAttribute('cy') ?? 5143500) / EMU
  const presRels = await readRels(zip, 'ppt/presentation.xml')
  const slideIds = deep(pres.documentElement, 'sldId').map(s => presRels[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? s.getAttribute('r:id')!]).filter(Boolean)

  // Theme colours
  const theme: Record<string, string> = { dk1: '#000000', lt1: '#FFFFFF', dk2: '#1F1F1F', lt2: '#EEEEEE', accent1: '#4472C4', accent2: '#ED7D31', accent3: '#A5A5A5', accent4: '#FFC000', accent5: '#5B9BD5', accent6: '#70AD47' }
  const themeFile = Object.keys(zip.files).find(f => /^ppt\/theme\/theme\d+\.xml$/.test(f))
  const th = themeFile ? await readXml(zip, themeFile) : null
  const scheme = th ? deep(th.documentElement, 'clrScheme')[0] : null
  scheme && Array.from(scheme.children).forEach(c => { const v = colorOf(c, theme); if (v) theme[c.localName] = v })

  const stage = stageElement(Math.ceil(SW / 0.75))
  const pages: HTMLElement[] = []
  try {
    for (let i = 0; i < slideIds.length; i++) {
      onProgress((i / slideIds.length) * 0.4, `Reading slide ${i + 1}…`)
      const path = slideIds[i]
      const slide = await readXml(zip, path)
      if (!slide) continue
      const rels = await readRels(zip, path)
      const layoutPath = Object.values(rels).find(p => p.includes('slideLayouts/'))
      const layout = layoutPath ? await readXml(zip, layoutPath) : null
      const layoutRels = layoutPath ? await readRels(zip, layoutPath) : {}
      const masterPath = Object.values(layoutRels).find(p => p.includes('slideMasters/'))
      const master = masterPath ? await readXml(zip, masterPath) : null
      const phPos: Record<string, ReturnType<typeof xfrmOf>> = {}
      for (const src of [master, layout]) {
        for (const sp of deep(src?.documentElement, 'sp')) {
          const k = phKey(sp); const x = xfrmOf(sp)
          if (k && x) { phPos[k] = x; phPos[k.split('|')[0] + '|'] = x }
        }
      }
      const el = document.createElement('div')
      el.style.cssText = `position:relative;width:${SW / 0.75}px;height:${SH / 0.75}px;overflow:hidden;background:#fff;font-family:Calibri,Arial,sans-serif;`
      // Background
      for (const src of [slide, layout, master]) {
        const bg = deep(src?.documentElement, 'bg')[0]
        if (!bg) continue
        const solid = deep(bg, 'solidFill')[0]
        if (solid) { const c = colorOf(solid, theme) ?? '#FFFFFF'; el.style.background = c; el.dataset.dark = isDark(c) ? '1' : ''; break }
        const blip = deep(bg, 'blip')[0]
        const relsFor = src === slide ? rels : src === layout ? layoutRels : masterPath ? await readRels(zip, masterPath) : {}
        const target = blip && relsFor[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ?? '']
        if (target && zip.file(target)) { el.style.background = `url(${await dataUrl(zip, target)}) center/cover`; break }
      }
      const ctx: Ctx = { zip, slidePath: path, rels }
      await renderShapes(el, slide.documentElement, ctx, theme, phPos)
      stage.appendChild(el)
      pages.push(el)
    }
    if (!pages.length) throw new Error('No slides were found in this file.')
    return await pagesToPdf(pages, e => e.offsetHeight, v => onProgress(0.4 + v * 0.6, 'Creating PDF pages…'))
  } finally { stage.remove() }
}

function isDark(hex: string) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  return (((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) < 110
}

async function dataUrl(zip: any, path: string) {
  const ext = path.split('.').pop()!.toLowerCase()
  const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : 'image/jpeg'
  return `data:${mime};base64,${await zip.file(path).async('base64')}`
}

async function renderShapes(el: HTMLElement, root: Element, ctx: Ctx, theme: Record<string, string>, phPos: Record<string, any>) {
  const tree = deep(root, 'spTree')[0]
  if (!tree) return
  const px = (pt: number) => `${pt / 0.75}px`
  const walk = async (node: Element, parent: HTMLElement) => {
    for (const sp of Array.from(node.children)) {
      const name = sp.localName
      if (name === 'grpSp') { await walk(sp, parent); continue }
      if (name !== 'sp' && name !== 'pic') continue
      const pos = xfrmOf(sp) ?? (phKey(sp) ? phPos[phKey(sp)!] ?? phPos[phKey(sp)!.split('|')[0] + '|'] : null)
      if (!pos) continue
      const box = document.createElement('div')
      box.style.cssText = `position:absolute;left:${px(pos.x)};top:${px(pos.y)};width:${px(pos.w)};height:${px(pos.h)};box-sizing:border-box;overflow:visible;`
      if (name === 'pic') {
        const blip = deep(sp, 'blip')[0]
        const target = blip && ctx.rels[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ?? '']
        if (target && ctx.zip.file(target)) {
          const img = document.createElement('img')
          img.src = await dataUrl(ctx.zip, target)
          img.style.cssText = 'width:100%;height:100%;object-fit:fill;display:block;'
          box.appendChild(img)
        }
        parent.appendChild(box); continue
      }
      const spPr = kid(sp, 'spPr')
      const fill = kid(spPr, 'solidFill'); if (fill) box.style.background = colorOf(fill, theme) ?? ''
      const ln = kid(spPr, 'ln'); const lnFill = kid(ln, 'solidFill')
      if (lnFill) box.style.border = `${Math.max(1, +(ln!.getAttribute('w') ?? 12700) / EMU / 0.75)}px solid ${colorOf(lnFill, theme)}`
      const geom = deep(spPr, 'prstGeom')[0]?.getAttribute('prst')
      if (geom === 'ellipse') box.style.borderRadius = '50%'
      if (geom === 'roundRect') box.style.borderRadius = '10px'
      const body = kid(sp, 'txBody')
      if (body) {
        const phEl = deep(sp, 'ph')[0]
        const ph = phEl ? (phEl.getAttribute('type') ?? 'body') : null
        const isTitle = ph === 'title' || ph === 'ctrTitle'
        const bodyPr = kid(body, 'bodyPr')
        const anchor = bodyPr?.getAttribute('anchor')
        box.style.display = 'flex'; box.style.flexDirection = 'column'
        box.style.justifyContent = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : isTitle ? 'center' : 'flex-start'
        box.style.padding = '4px 8px'
        for (const p of kids(body, 'p')) {
          const pEl = document.createElement('div')
          const pPr = kid(p, 'pPr')
          const algn = pPr?.getAttribute('algn')
          pEl.style.textAlign = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : algn === 'l' ? 'left' : ph === 'ctrTitle' || ph === 'subTitle' ? 'center' : 'left'
          pEl.style.lineHeight = '1.15'
          pEl.style.minHeight = '0.6em'
          const bullet = !isTitle && ph !== 'subTitle' && (ph === 'body' || !!kid(pPr, 'buChar')) && !kid(pPr, 'buNone') && kids(p, 'r').length > 0
          if (bullet) pEl.style.paddingLeft = '1em'
          let first = true
          for (const r of kids(p, 'r').concat(kids(p, 'fld'))) {
            const rPr = kid(r, 'rPr')
            const span = document.createElement('span')
            const size = +(rPr?.getAttribute('sz') ?? (isTitle ? 4000 : ph ? 2200 : 1800)) / 100
            span.style.fontSize = `${size / 0.75}px`
            if (rPr?.getAttribute('b') === '1') span.style.fontWeight = 'bold'
            if (rPr?.getAttribute('i') === '1') span.style.fontStyle = 'italic'
            if (rPr?.getAttribute('u') && rPr.getAttribute('u') !== 'none') span.style.textDecoration = 'underline'
            span.style.color = colorOf(kid(rPr, 'solidFill'), theme) ?? (el.dataset.dark ? '#fff' : '#000')
            span.textContent = (bullet && first ? '• ' : '') + (kid(r, 't')?.textContent ?? '')
            first = false
            pEl.appendChild(span)
          }
          box.appendChild(pEl)
        }
      }
      parent.appendChild(box)
    }
  }
  await walk(tree, el)
}

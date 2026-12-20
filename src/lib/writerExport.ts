// Converts a Markmix Writer document (TipTap JSON) into Word, Markdown, RTF, HTML and plain text.
export type JNode = { type: string; attrs?: Record<string, any>; content?: JNode[]; text?: string; marks?: { type: string; attrs?: Record<string, any> }[] }

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const hex6 = (c?: string) => {
  if (!c) return undefined
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1)
  if (/^#[0-9a-f]{3}$/i.test(c)) return c.slice(1).split('').map(x => x + x).join('')
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('') : undefined
}
const ptOf = (s?: string) => { if (!s) return undefined; const n = parseFloat(s); return s.endsWith('px') ? n * 0.75 : n }

async function imageInfo(src: string): Promise<{ data: Uint8Array; type: 'png' | 'jpg' | 'gif' | 'bmp'; w: number; h: number } | null> {
  try {
    const blob = await (await fetch(src)).blob()
    const type = blob.type.includes('png') ? 'png' : blob.type.includes('gif') ? 'gif' : blob.type.includes('bmp') ? 'bmp' : 'jpg'
    const bmp = await createImageBitmap(blob)
    const s = Math.min(1, 600 / bmp.width)
    const r = { data: new Uint8Array(await blob.arrayBuffer()), type: type as any, w: Math.round(bmp.width * s), h: Math.round(bmp.height * s) }
    bmp.close()
    return r
  } catch { return null }
}

export async function toDocx(doc: JNode, page: 'A4' | 'Letter'): Promise<Blob> {
  const D = await import('docx')
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, LevelFormat, ExternalHyperlink, Table, TableRow, TableCell, WidthType, ImageRun, PageBreak, ShadingType } = D
  const align = (a?: string) => a === 'center' ? AlignmentType.CENTER : a === 'right' ? AlignmentType.RIGHT : a === 'justify' ? AlignmentType.JUSTIFIED : undefined

  const runs = async (nodes: JNode[] = []): Promise<any[]> => {
    const out: any[] = []
    for (const n of nodes) {
      if (n.type === 'hardBreak') { out.push(new TextRun({ break: 1 })); continue }
      if (n.type === 'image' && n.attrs?.src) {
        const img = await imageInfo(n.attrs.src)
        if (img) out.push(new ImageRun({ type: img.type, data: img.data, transformation: { width: img.w, height: img.h } } as any))
        continue
      }
      if (n.type !== 'text') continue
      const m = Object.fromEntries((n.marks ?? []).map(x => [x.type, x.attrs ?? {}]))
      const ts = m.textStyle ?? {}
      const opts: any = {
        text: n.text ?? '', bold: !!m.bold, italics: !!m.italic, strike: !!m.strike,
        underline: m.underline ? {} : undefined, color: hex6(ts.color), font: ts.fontFamily?.split(',')[0].replace(/["']/g, '').trim() || undefined,
        size: ptOf(ts.fontSize) ? Math.round(ptOf(ts.fontSize)! * 2) : undefined,
        shading: m.highlight ? { type: ShadingType.CLEAR, color: 'auto', fill: hex6(m.highlight.color) ?? 'FFF59D' } : undefined
      }
      if (m.code) opts.font = 'Courier New'
      if (m.link) out.push(new ExternalHyperlink({ link: m.link.href, children: [new TextRun({ ...opts, style: 'Hyperlink' })] }))
      else out.push(new TextRun(opts))
    }
    return out
  }

  const blocks = async (nodes: JNode[] = [], list?: { ref: string; level: number }): Promise<any[]> => {
    const out: any[] = []
    for (const n of nodes) {
      const a = n.attrs ?? {}
      switch (n.type) {
        case 'paragraph':
          out.push(new Paragraph({ alignment: align(a.textAlign), children: await runs(n.content), spacing: a.lineHeight ? { line: Math.round(parseFloat(a.lineHeight) * 240) } : undefined, numbering: list ? { reference: list.ref, level: list.level } : undefined }))
          break
        case 'heading':
          out.push(new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4][Math.min(3, (a.level ?? 1) - 1)], alignment: align(a.textAlign), children: await runs(n.content) }))
          break
        case 'blockquote':
          for (const p of await blocks(n.content)) out.push(p)
          break
        case 'codeBlock':
          for (const line of (n.content?.map(c => c.text).join('') ?? '').split('\n')) out.push(new Paragraph({ children: [new TextRun({ text: line, font: 'Courier New', size: 20 })] }))
          break
        case 'bulletList': case 'orderedList':
          for (const li of n.content ?? []) {
            const ref = n.type === 'bulletList' ? 'bullet' : 'num'
            for (const child of li.content ?? []) {
              if (child.type === 'paragraph') out.push(...await blocks([child], { ref, level: Math.min(3, list ? list.level + 1 : 0) }))
              else out.push(...await blocks([child], { ref, level: Math.min(3, list ? list.level + 1 : 0) }))
            }
          }
          break
        case 'horizontalRule':
          out.push(new Paragraph({ border: { bottom: { style: 'single' as any, size: 6, color: 'AAAAAA', space: 1 } }, children: [] }))
          break
        case 'pageBreak':
          out.push(new Paragraph({ children: [new PageBreak()] }))
          break
        case 'image':
          out.push(new Paragraph({ children: await runs([n]) }))
          break
        case 'table': {
          const rows = []
          for (const r of n.content ?? []) {
            const cells = []
            for (const c of r.content ?? []) {
              cells.push(new TableCell({ children: (await blocks(c.content)) as any, columnSpan: c.attrs?.colspan ?? 1, shading: c.type === 'tableHeader' ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EFEFF5' } : undefined }))
            }
            rows.push(new TableRow({ children: cells }))
          }
          out.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }))
          out.push(new Paragraph({ children: [] }))
          break
        }
      }
    }
    return out
  }

  const level = (fmt: any, text: (i: number) => string) => [0, 1, 2, 3].map(i => ({ level: i, format: fmt, text: text(i), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } } }))
  const size = page === 'A4' ? { width: 11906, height: 16838 } : { width: 12240, height: 15840 }
  const document = new Document({
    styles: { default: { document: { run: { font: 'Calibri', size: 24 } } } },
    numbering: { config: [
      { reference: 'bullet', levels: level(LevelFormat.BULLET, i => ['•', '◦', '▪', '•'][i]) },
      { reference: 'num', levels: level(LevelFormat.DECIMAL, i => `%${i + 1}.`) }
    ] },
    sections: [{ properties: { page: { size, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children: await blocks(doc.content) }]
  })
  return new Blob([await Packer.toBlob(document)], { type: DOCX_MIME })
}

// ---------- Markdown ----------
function mdInline(nodes: JNode[] = []): string {
  return nodes.map(n => {
    if (n.type === 'hardBreak') return '  \n'
    if (n.type === 'image') return `![${n.attrs?.alt ?? ''}](${String(n.attrs?.src).startsWith('data:') ? 'image' : n.attrs?.src})`
    let t = (n.text ?? '').replace(/([*_`[\]\\])/g, '\\$1')
    const marks = (n.marks ?? []).map(m => m.type)
    if (marks.includes('code')) t = '`' + (n.text ?? '') + '`'
    if (marks.includes('bold')) t = `**${t}**`
    if (marks.includes('italic')) t = `*${t}*`
    if (marks.includes('strike')) t = `~~${t}~~`
    const link = n.marks?.find(m => m.type === 'link')
    if (link) t = `[${t}](${link.attrs?.href})`
    return t
  }).join('')
}
export function toMarkdown(doc: JNode): string {
  const out: string[] = []
  const walk = (nodes: JNode[] = [], indent = '') => {
    for (const n of nodes) {
      switch (n.type) {
        case 'paragraph': out.push(indent + mdInline(n.content), ''); break
        case 'heading': out.push('#'.repeat(n.attrs?.level ?? 1) + ' ' + mdInline(n.content), ''); break
        case 'blockquote': { const start = out.length; walk(n.content); for (let i = start; i < out.length; i++) if (out[i]) out[i] = '> ' + out[i]; break }
        case 'codeBlock': out.push('```', n.content?.map(c => c.text).join('') ?? '', '```', ''); break
        case 'horizontalRule': case 'pageBreak': out.push('---', ''); break
        case 'image': out.push(mdInline([n]), ''); break
        case 'bulletList': case 'orderedList':
          (n.content ?? []).forEach((li, i) => {
            const mark = n.type === 'bulletList' ? '-' : `${i + 1}.`
            li.content?.forEach((c, k) => {
              if (c.type === 'paragraph') out.push(`${indent}${k === 0 ? mark : ' '.repeat(mark.length)} ${mdInline(c.content)}`)
              else walk([c], indent + '   ')
            })
          })
          out.push('')
          break
        case 'table': {
          const rows = (n.content ?? []).map(r => (r.content ?? []).map(c => (c.content ?? []).map(p => mdInline(p.content)).join(' ').replace(/\|/g, '\\|')))
          if (rows.length) {
            out.push(`| ${rows[0].join(' | ')} |`, `| ${rows[0].map(() => '---').join(' | ')} |`)
            rows.slice(1).forEach(r => out.push(`| ${r.join(' | ')} |`))
            out.push('')
          }
        }
      }
    }
  }
  walk(doc.content)
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

// ---------- RTF ----------
const rtfEsc = (s: string) => [...s].map(ch => {
  const c = ch.codePointAt(0)!
  if (ch === '\\' || ch === '{' || ch === '}') return '\\' + ch
  if (c > 127) return c > 0xffff ? '?' : `\\u${c > 32767 ? c - 65536 : c}?`
  return ch
}).join('')
export function toRtf(doc: JNode): string {
  const colors: string[] = ['000000']
  const ci = (hex?: string) => { if (!hex) return 0; const i = colors.indexOf(hex); if (i >= 0) return i; colors.push(hex); return colors.length - 1 }
  const inline = (nodes: JNode[] = []) => nodes.map(n => {
    if (n.type === 'hardBreak') return '\\line '
    if (n.type !== 'text') return ''
    const m = Object.fromEntries((n.marks ?? []).map(x => [x.type, x.attrs ?? {}]))
    let pre = '', post = ''
    if (m.bold) { pre += '\\b '; post = '\\b0 ' + post }
    if (m.italic) { pre += '\\i '; post = '\\i0 ' + post }
    if (m.underline) { pre += '\\ul '; post = '\\ulnone ' + post }
    if (m.strike) { pre += '\\strike '; post = '\\strike0 ' + post }
    const col = hex6(m.textStyle?.color)
    if (col) { pre += `\\cf${ci(col)} `; post = '\\cf0 ' + post }
    const pt = ptOf(m.textStyle?.fontSize)
    if (pt) { pre += `\\fs${Math.round(pt * 2)} `; post = '\\fs24 ' + post }
    return `{${pre}${rtfEsc(n.text ?? '')}${post}}`
  }).join('')
  const body: string[] = []
  const walk = (nodes: JNode[] = [], bullet = '') => nodes.forEach(n => {
    const al = n.attrs?.textAlign === 'center' ? '\\qc' : n.attrs?.textAlign === 'right' ? '\\qr' : n.attrs?.textAlign === 'justify' ? '\\qj' : '\\ql'
    if (n.type === 'paragraph') body.push(`{\\pard${al}\\sa160 ${bullet}${inline(n.content)}\\par}`)
    else if (n.type === 'heading') body.push(`{\\pard${al}\\sa200\\b\\fs${[48, 36, 30, 26][Math.min(3, (n.attrs?.level ?? 1) - 1)]} ${inline(n.content)}\\par}`)
    else if (n.type === 'bulletList' || n.type === 'orderedList') (n.content ?? []).forEach((li, i) => walk(li.content, n.type === 'bulletList' ? '\\bullet\\tab ' : `${i + 1}.\\tab `))
    else if (n.type === 'pageBreak') body.push('\\page')
    else if (n.type === 'table') (n.content ?? []).forEach(r => body.push(`{\\pard ${(r.content ?? []).map(c => (c.content ?? []).map(p => inline(p.content)).join(' ')).join('\\tab ')}\\par}`))
    else if (n.content) walk(n.content)
  })
  walk(doc.content)
  const colorTable = `{\\colortbl;${colors.map(h => `\\red${parseInt(h.slice(0, 2), 16)}\\green${parseInt(h.slice(2, 4), 16)}\\blue${parseInt(h.slice(4, 6), 16)};`).join('')}}`
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Calibri;}}${colorTable}\\fs24\n${body.join('\n')}\n}`
}

export function toHtmlDocument(title: string, bodyHtml: string, page: 'A4' | 'Letter') {
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page { size: ${page}; margin: 2.54cm; }
body { font-family: Calibri, Carlito, Arial, sans-serif; font-size: 12pt; line-height: 1.45; color: #111; max-width: 17cm; margin: 2rem auto; }
h1 { font-size: 24pt; } h2 { font-size: 18pt; } h3 { font-size: 15pt; }
table { border-collapse: collapse; width: 100%; margin: 8pt 0; } td, th { border: 1px solid #bbb; padding: 4pt 6pt; vertical-align: top; } th { background: #efeff5; }
blockquote { border-left: 3pt solid #ccc; margin-left: 0; padding-left: 10pt; color: #444; }
img { max-width: 100%; } mark { padding: 0 1px; }
.page-break { break-after: page; page-break-after: always; height: 0; border: 0; }
@media print { body { margin: 0; max-width: none; } }
</style></head><body>${bodyHtml}</body></html>`
}

/** Very small Markdown → HTML for opening .md files. */
export function markdownToHtml(md: string): string {
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
  const inline = (s: string) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/_([^_]+)_/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  const lines = md.replace(/\r/g, '').split('\n')
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null, para: string[] = []
  const flushP = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = [] } }
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null } }
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    let m: RegExpMatchArray | null
    if (/^```/.test(l)) { flushP(); closeList(); const code: string[] = []; while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]); out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { flushP(); closeList(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) { flushP(); closeList(); out.push('<hr>'); continue }
    if ((m = l.match(/^\s*[-*+]\s+(.*)$/))) { flushP(); if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul' } out.push(`<li>${inline(m[1])}</li>`); continue }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol' } out.push(`<li>${inline(m[1])}</li>`); continue }
    if ((m = l.match(/^>\s?(.*)$/))) { flushP(); closeList(); out.push(`<blockquote><p>${inline(m[1])}</p></blockquote>`); continue }
    if (!l.trim()) { flushP(); closeList(); continue }
    para.push(l.trim())
  }
  flushP(); closeList()
  return out.join('\n')
}

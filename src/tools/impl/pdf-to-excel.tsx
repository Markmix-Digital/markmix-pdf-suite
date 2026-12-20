import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, readBytes, type OutFile } from '../../lib/files'
import { openPdf, pageLines, type TextLine } from '../../lib/pdf'

type Cell = { x: number; text: string }

/** Split each line into cells wherever there is a wide gap, then line the cells up into columns. */
function pageToRows(lines: TextLine[]): string[][] {
  const rows: Cell[][] = lines.map(l => {
    const cells: Cell[] = []
    let cur: Cell | null = null, end = -Infinity
    for (const it of l.items) {
      if (!it.str.trim()) { end = Math.max(end, it.x + it.w); continue }
      if (cur && it.x - end < l.size * 1.2) { cur.text += (it.x - end > l.size * 0.2 ? ' ' : '') + it.str }
      else { cur = { x: it.x, text: it.str }; cells.push(cur) }
      end = it.x + it.w
    }
    return cells.map(c => ({ ...c, text: c.text.trim() }))
  })
  const xs = rows.flat().map(c => c.x).sort((a, b) => a - b)
  const anchors: number[] = []
  for (const x of xs) if (!anchors.length || x - anchors[anchors.length - 1] > 14) anchors.push(x)
  return rows.map(cells => {
    const r: string[] = new Array(anchors.length).fill('')
    for (const c of cells) {
      let k = 0
      for (let i = 0; i < anchors.length; i++) if (anchors[i] <= c.x + 6) k = i
      r[k] = r[k] ? `${r[k]} ${c.text}` : c.text
    }
    return r
  })
}

const asValue = (s: string): string | number => {
  const t = s.replace(/[,\s]/g, '').replace(/^(GH₵|GHS|\$|€|£)/, '')
  return /^-?\d+(\.\d+)?$/.test(t) && t.length < 16 ? parseFloat(t) : s
}

export default function PdfToExcel() {
  const [files, setFiles] = useState<File[]>([])
  const [oneSheet, setOneSheet] = useState(false)
  const job = useJob()

  const go = () => job.run(async p => {
    const { default: ExcelJS } = await import('exceljs')
    const out: OutFile[] = []
    for (let f = 0; f < files.length; f++) {
      const doc = await openPdf(await readBytes(files[f]))
      const wb = new ExcelJS.Workbook()
      wb.creator = 'Markmix PDF Suite'
      let shared = oneSheet ? wb.addWorksheet('Data') : null
      let any = false
      for (let i = 1; i <= doc.numPages; i++) {
        p((f + i / doc.numPages) / files.length, `${files[f].name}: page ${i}`)
        const rows = pageToRows(await pageLines(await doc.getPage(i)))
        if (rows.length) any = true
        const ws = shared ?? wb.addWorksheet(`Page ${i}`)
        for (const r of rows) ws.addRow(r.map(asValue))
        if (shared && i < doc.numPages) ws.addRow([])
        ws.columns.forEach(col => {
          let w = 8
          col.eachCell?.({ includeEmpty: false }, c => { w = Math.max(w, Math.min(60, String(c.value ?? '').length + 2)) })
          col.width = w
        })
      }
      doc.loadingTask.destroy()
      if (!any) throw new Error(`${files[f].name} has no text. If it is a scan, run OCR PDF first.`)
      const buf = await wb.xlsx.writeBuffer()
      out.push({ name: `${baseName(files[f].name)}.xlsx`, blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) })
      shared = null
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <label className="check"><input type="checkbox" checked={oneSheet} onChange={e => setOneSheet(e.target.checked)} /> Put all pages in one sheet (instead of one sheet per page)</label>
        <div className="note">Works best with PDFs created from Excel or accounting software. Numbers become real numbers you can calculate with.</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to Excel</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

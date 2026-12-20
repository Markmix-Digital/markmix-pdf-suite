import React, { useEffect, useRef, useState } from 'react'
import { PDFDocument, degrees } from '@cantoo/pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ArrowLeft, ArrowRight, RotateCw, Trash2, FilePlus, Copy } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { PageThumb } from '../../components/PdfThumbs'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { openPdf } from '../../lib/pdf'
import { baseName, pdfBlob, readBytes } from '../../lib/files'

type Src = { bytes: Uint8Array; doc: PDFDocumentProxy; name: string }
type Item = { key: number; src: number; page: number; rotate: number } | { key: number; src: -1; page: -1; rotate: 0 }

let keySeq = 1

export default function OrganizePdf() {
  const [srcs, setSrcs] = useState<Src[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [err, setErr] = useState('')
  const job = useJob()
  const srcRef = useRef<Src[]>([])

  const addFiles = async (files: File[]) => {
    setErr('')
    try {
      for (const f of files) {
        const bytes = await readBytes(f)
        const doc = await openPdf(bytes)
        const index = srcRef.current.length
        srcRef.current = [...srcRef.current, { bytes, doc, name: f.name }]
        setSrcs(srcRef.current)
        const added: Item[] = Array.from({ length: doc.numPages }, (_, p) => ({ key: keySeq++, src: index, page: p, rotate: 0 }))
        setItems(it => [...it, ...added])
      }
    } catch (e: any) { setErr(e.message) }
  }
  useEffect(() => () => srcRef.current.forEach(s => s.doc.loadingTask.destroy()), [])

  const move = (i: number, d: number) => setItems(it => {
    const j = i + d
    if (j < 0 || j >= it.length) return it
    const n = [...it]; [n[i], n[j]] = [n[j], n[i]]; return n
  })
  const rotate = (i: number) => setItems(it => it.map((x, k) => k === i && x.src >= 0 ? { ...x, rotate: (x.rotate + 90) % 360 } : x))
  const remove = (i: number) => setItems(it => it.filter((_, k) => k !== i))
  const duplicate = (i: number) => setItems(it => [...it.slice(0, i + 1), { ...it[i], key: keySeq++ }, ...it.slice(i + 1)])
  const blank = (i: number) => setItems(it => [...it.slice(0, i + 1), { key: keySeq++, src: -1, page: -1, rotate: 0 }, ...it.slice(i + 1)])

  const save = () => job.run(async p => {
    if (!items.length) throw new Error('There are no pages left.')
    const out = await PDFDocument.create()
    const loaded = await Promise.all(srcs.map(s => PDFDocument.load(s.bytes)))
    for (let i = 0; i < items.length; i++) {
      p(i / items.length)
      const it = items[i]
      if (it.src < 0) {
        const prev = out.getPageCount() ? out.getPage(out.getPageCount() - 1).getSize() : { width: 595.28, height: 841.89 }
        out.addPage([prev.width, prev.height])
        continue
      }
      const [pg] = await out.copyPages(loaded[it.src], [it.page])
      pg.setRotation(degrees((pg.getRotation().angle + it.rotate) % 360))
      out.addPage(pg)
    }
    return [{ name: `${baseName(srcs[0].name)}-organized.pdf`, blob: pdfBlob(await out.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); srcRef.current = []; setSrcs([]); setItems([]) }} />
  if (!srcs.length) return <div className="stack"><FileDrop accept="application/pdf,.pdf" multiple onFiles={addFiles} /><ErrorNote error={err} /></div>

  const btn = (label: string, icon: React.ReactNode, fn: () => void) => <button className="mini" title={label} aria-label={label} onClick={e => { e.stopPropagation(); fn() }}>{icon}</button>
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="status">{items.length} pages. Use the buttons under each page to move, rotate, duplicate, insert a blank page after it, or delete it.</div>
        <ErrorNote error={err || job.error} />
        <div className="row">
          <button className="btn btn-primary btn-lg" disabled={job.busy} onClick={save}>Save PDF</button>
          <label className="btn btn-outline"><FilePlus size={18} /> Add pages from another PDF
            <input type="file" hidden accept="application/pdf,.pdf" multiple onChange={e => { e.target.files && addFiles(Array.from(e.target.files)); e.target.value = '' }} />
          </label>
        </div>
      </div>
      {job.busy && <Progress value={job.progress} />}
      <div className="panel">
        <div className="thumbs">
          {items.map((it, i) => (
            <div className="thumb" key={it.key}>
              {it.src >= 0
                ? <PageThumb doc={srcs[it.src].doc} index={it.page} rotate={it.rotate} />
                : <div style={{ minHeight: 120, display: 'grid', placeItems: 'center' }}><div style={{ width: 80, height: 110, background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.2)' }} /></div>}
              <div>{i + 1}{srcs.length > 1 && it.src >= 0 ? ` · file ${it.src + 1}` : ''}{it.src < 0 ? ' · blank' : ''}</div>
              <div className="tools-row">
                {btn('Move left', <ArrowLeft size={14} />, () => move(i, -1))}
                {btn('Rotate', <RotateCw size={14} />, () => rotate(i))}
                {btn('Duplicate', <Copy size={14} />, () => duplicate(i))}
                {btn('Insert blank page after', <FilePlus size={14} />, () => blank(i))}
                {btn('Delete', <Trash2 size={14} />, () => remove(i))}
                {btn('Move right', <ArrowRight size={14} />, () => move(i, 1))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

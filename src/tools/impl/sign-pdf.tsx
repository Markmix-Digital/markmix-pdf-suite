import { useEffect, useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Plus, CalendarDays, Copy, Trash2 } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { PageEditor, newId, type EditorItem } from '../../components/PageEditor'
import { ItemView } from '../../components/ItemView'
import { SignaturePad } from '../../components/SignaturePad'
import { applyItems, measureText, type EditData } from '../../lib/applyItems'
import { baseName, pdfBlob } from '../../lib/files'

const KEY = 'mx-signatures'
const loadSaved = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const save = (s: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(s.slice(0, 4))) } catch { /* storage full or blocked */ } }
const ratioOf = (png: string) => new Promise<number>(r => { const i = new Image(); i.onload = () => r(i.height / i.width); i.src = png })

export default function SignPdf() {
  const pdf = usePdf()
  const job = useJob()
  const [sigs, setSigs] = useState<string[]>(loadSaved)
  const [active, setActive] = useState<string | null>(sigs[0] ?? null)
  const [making, setMaking] = useState(sigs.length === 0)
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<EditorItem<EditData>[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [ratio, setRatio] = useState(0.35)
  const [dims, setDims] = useState({ w: 595, h: 842 })

  useEffect(() => { if (active) ratioOf(active).then(setRatio) }, [active])
  useEffect(() => {
    pdf.doc?.getPage(page + 1).then(p => { const v = p.getViewport({ scale: 1 }); setDims({ w: v.width, h: v.height }) })
  }, [pdf.doc, page])

  const sigItem = (pg: number, x: number, y: number): EditorItem<EditData> => {
    const w = 0.28
    return { id: newId(), page: pg, x: Math.min(x, 1 - w), y, w, h: w * ratio * (dims.w / dims.h), data: { kind: 'image', png: active! } }
  }
  const addDate = () => {
    const text = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
    const m = measureText(text, 12)
    const it: EditorItem<EditData> = { id: newId(), page, x: 0.1, y: 0.85, w: m.w / dims.w, h: m.h / dims.h, data: { kind: 'text', text, size: 12, color: '#111111' } }
    setItems(l => [...l, it]); setSel(it.id)
  }
  const everyPage = () => {
    const s = items.find(i => i.id === sel)
    if (!s || !pdf.doc) return
    const copies = Array.from({ length: pdf.doc.numPages }, (_, p) => p).filter(p => p !== s.page).map(p => ({ ...s, id: newId(), page: p }))
    setItems(l => [...l, ...copies])
  }

  const finish = () => job.run(async p => {
    p(0.1, 'Reading the PDF…'); await tick()
    const doc = await PDFDocument.load(pdf.bytes!)
    p(0.35, `Placing ${items.length} item${items.length === 1 ? '' : 's'}…`); await tick()
    await applyItems(doc, items)
    p(0.65, 'Saving the signed PDF…'); await tick()
    return [{ name: `${baseName(pdf.file!.name)}-signed.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear(); setItems([]) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => { setItems([]); setPage(0); pdf.load(f[0]) }} /><ErrorNote error={pdf.error} /></div>
  if (making) return <SignaturePad onCancel={sigs.length ? () => setMaking(false) : undefined} onDone={png => { const n = [png, ...sigs]; setSigs(n); save(n); setActive(png); setMaking(false) }} />

  return (
    <div className="stack">
      <div className="panel stack" style={{ position: 'sticky', top: 66, zIndex: 4 }}>
        <div className="row">
          {sigs.map((s, i) => (
            <button key={i} onClick={() => setActive(s)} className="btn btn-outline" style={{ background: '#fff', padding: 6, outline: active === s ? '2px solid var(--brand)' : undefined, position: 'relative' }}>
              <img src={s} alt={`Signature ${i + 1}`} style={{ height: 36, maxWidth: 140, objectFit: 'contain' }} />
            </button>
          ))}
          <button className="btn btn-sm btn-outline" onClick={() => setMaking(true)}><Plus size={15} /> New signature</button>
          <button className="btn btn-sm btn-outline" onClick={addDate}><CalendarDays size={15} /> Add date</button>
          {sel && <button className="btn btn-sm btn-outline" onClick={everyPage}><Copy size={15} /> Put on every page</button>}
          {active && <button className="btn btn-sm btn-outline" aria-label="Forget this signature" onClick={() => { const n = sigs.filter(s => s !== active); setSigs(n); save(n); setActive(n[0] ?? null); if (!n.length) setMaking(true) }}><Trash2 size={15} /></button>}
          <button className="btn btn-primary" style={{ marginLeft: 'auto' }} disabled={!items.length || job.busy} onClick={finish}>Finish & download</button>
        </div>
        <div className="status">Tap the page where you want to sign, then drag or resize it. Saved signatures stay only on this device.</div>
        <ErrorNote error={job.error} />
      </div>
      {job.busy && <Progress />}
      <div className="panel">
        <PageEditor doc={pdf.doc} page={page} setPage={p => { setPage(p); setSel(null) }} items={items} setItems={setItems} selected={sel} setSelected={setSel}
          render={(it, s) => <ItemView item={it} scalePx={s} />}
          onPlace={active ? (x, y) => sigItem(page, x, y) : undefined}
          keepAspect={() => true} />
      </div>
    </div>
  )
}

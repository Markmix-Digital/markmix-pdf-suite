import React, { useEffect, useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { Type, ImagePlus, Square, Circle, Highlighter, Eraser, PenTool, MousePointer2 } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { PageEditor, newId, type EditorItem } from '../../components/PageEditor'
import { ItemView, strokeToItem } from '../../components/ItemView'
import { applyItems, measureText, type EditData } from '../../lib/applyItems'
import { baseName, pdfBlob } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'

type Tool = 'select' | 'text' | 'image' | 'rect' | 'ellipse' | 'highlight' | 'whiteout' | 'draw'
const TOOLS: [Tool, string, React.ReactNode][] = [
  ['select', 'Select', <MousePointer2 size={17} />], ['text', 'Text', <Type size={17} />], ['image', 'Image', <ImagePlus size={17} />],
  ['rect', 'Box', <Square size={17} />], ['ellipse', 'Circle', <Circle size={17} />], ['highlight', 'Highlight', <Highlighter size={17} />],
  ['whiteout', 'White-out', <Eraser size={17} />], ['draw', 'Draw', <PenTool size={17} />]
]

export default function EditPdf() {
  const pdf = usePdf()
  const job = useJob()
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<EditorItem<EditData>[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [tool, setTool] = useState<Tool>('text')
  const [color, setColor] = useState('#111111')
  const [size, setSize] = useState(14)
  const [pendingImg, setPendingImg] = useState<{ png: string; ratio: number } | null>(null)

  // Page size in points, for sizing text boxes.
  const [dims, setDims] = useState({ w: 595, h: 842 })
  useEffect(() => {
    if (!pdf.doc) return
    pdf.doc.getPage(page + 1).then(p => { const v = p.getViewport({ scale: 1 }); setDims({ w: v.width, h: v.height }) })
  }, [pdf.doc, page])
  const pdfW = { current: dims }

  const selected = items.find(i => i.id === sel)
  const update = (patch: Partial<EditData>) => setItems(list => list.map(it => {
    if (it.id !== sel) return it
    const data = { ...it.data, ...patch } as EditData
    if (data.kind === 'text') {
      const pageW = pdfW.current
      const m = measureText(data.text || ' ', data.size, data.bold)
      return { ...it, data, w: Math.min(1 - it.x, m.w / pageW.w), h: Math.min(1 - it.y, m.h / pageW.h) }
    }
    return { ...it, data }
  }))


  const place = (x: number, y: number): EditorItem<EditData> | null => {
    const id = newId()
    const base = { id, page, x, y }
    if (tool === 'text') {
      const m = measureText('Type here', size)
      const it = { ...base, w: m.w / pdfW.current.w, h: m.h / pdfW.current.h, data: { kind: 'text', text: 'Type here', size, color } as EditData }
      setTool('select')
      return it
    }
    if (tool === 'image') {
      if (!pendingImg) return null
      const w = 0.3
      return { ...base, w, h: w * pendingImg.ratio * (pdfW.current.w / pdfW.current.h), data: { kind: 'image', png: pendingImg.png } }
    }
    const box = { ...base, w: 0.2, h: tool === 'highlight' ? 0.025 : 0.08 }
    if (tool === 'rect') return { ...box, data: { kind: 'rect', stroke: color, fill: null, width: 2 } }
    if (tool === 'ellipse') return { ...box, data: { kind: 'ellipse', stroke: color, fill: null, width: 2 } }
    if (tool === 'highlight') return { ...box, data: { kind: 'highlight', color: '#FFE234' } }
    if (tool === 'whiteout') return { ...box, h: 0.03, data: { kind: 'whiteout' } }
    return null
  }

  const loadImage = async (f: File) => {
    const bmp = await decodeImage(f); const c = bitmapToCanvas(bmp, 1600); bmp.close()
    setPendingImg({ png: c.toDataURL('image/png'), ratio: c.height / c.width }); setTool('image')
  }

  const save = () => job.run(async () => {
    const doc = await PDFDocument.load(pdf.bytes!)
    await applyItems(doc, items)
    return [{ name: `${baseName(pdf.file!.name)}-edited.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear(); setItems([]) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => { setItems([]); setPage(0); pdf.load(f[0]) }} /><ErrorNote error={pdf.error} /></div>

  return (
    <div className="stack">
      <div className="panel stack" style={{ position: 'sticky', top: 66, zIndex: 4 }}>
        <div className="toolbar">
          {TOOLS.map(([t, label, icon]) => t === 'image'
            ? <label key={t} className={`btn btn-sm ${tool === t ? 'btn-primary' : 'btn-outline'}`}>{icon} {label}<input type="file" hidden accept={IMAGE_ACCEPT} onChange={e => { e.target.files?.[0] && loadImage(e.target.files[0]); e.target.value = '' }} /></label>
            : <button key={t} className={`btn btn-sm ${tool === t ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTool(t)}>{icon} {label}</button>)}
          <input type="color" aria-label="Colour" value={color} onChange={e => { setColor(e.target.value); if (selected && 'color' in selected.data) update({ color: e.target.value } as any); if (selected && 'stroke' in selected.data) update({ stroke: e.target.value } as any) }} style={{ width: 40, height: 34, border: 0, background: 'none' }} />
          <button className="btn btn-primary" style={{ marginLeft: 'auto' }} disabled={job.busy || !items.length} onClick={save}>Save PDF</button>
        </div>
        <div className="status">
          {tool === 'select' ? 'Drag items to move them; use the corner handle to resize.' : tool === 'draw' ? 'Draw on the page with your finger or mouse.' : tool === 'image' && !pendingImg ? 'Choose an image, then tap the page to place it.' : `Tap the page to add ${tool === 'text' ? 'text' : 'it'}.`}
        </div>
        {selected?.data.kind === 'text' && (
          <div className="row">
            <textarea className="input" rows={2} style={{ flex: 1, minWidth: 200 }} value={selected.data.text} onChange={e => update({ text: e.target.value })} autoFocus />
            <label className="field" style={{ width: 90 }}>Size<input className="input" type="number" min={6} max={96} value={selected.data.size} onChange={e => { setSize(+e.target.value || 14); update({ size: +e.target.value || 14 }) }} /></label>
            <label className="check"><input type="checkbox" checked={!!selected.data.bold} onChange={e => update({ bold: e.target.checked })} /> Bold</label>
          </div>
        )}
        {(selected?.data.kind === 'rect' || selected?.data.kind === 'ellipse') && (
          <label className="check"><input type="checkbox" checked={!!selected.data.fill} onChange={e => update({ fill: e.target.checked ? color : null } as any)} /> Fill with colour</label>
        )}
        <ErrorNote error={job.error} />
      </div>
      {job.busy && <Progress />}
      <div className="panel">
        <PageEditor doc={pdf.doc} page={page} setPage={p => { setPage(p); setSel(null) }} items={items} setItems={setItems} selected={sel} setSelected={setSel}
          render={(it, s) => <ItemView item={it} scalePx={s} />}
          onPlace={tool === 'select' || tool === 'draw' ? undefined : place}
          onDraw={tool === 'draw' ? pts => setItems(l => [...l, strokeToItem(pts, page, newId(), color, 2)]) : undefined}
          keepAspect={it => it.data.kind === 'image' || it.data.kind === 'text'} />
      </div>
    </div>
  )
}

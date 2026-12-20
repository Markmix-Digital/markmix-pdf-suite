import { useEffect, useState } from 'react'
import { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } from '@cantoo/pdf-lib'
import { TextCursorInput, SquareCheck } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { usePdf } from '../../components/usePdf'
import { PageEditor, newId, type EditorItem } from '../../components/PageEditor'
import { ItemView } from '../../components/ItemView'
import { applyItems, type EditData } from '../../lib/applyItems'
import { baseName, pdfBlob } from '../../lib/files'

type Field = { name: string; type: 'text' | 'check' | 'select' | 'radio'; value: string | boolean; options?: string[]; multiline?: boolean }

export default function PdfForms() {
  const pdf = usePdf()
  const job = useJob()
  const [fields, setFields] = useState<Field[] | null>(null)
  const [mode, setMode] = useState<'fill' | 'add'>('fill')
  const [flatten, setFlatten] = useState(false)
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<EditorItem<EditData>[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [addKind, setAddKind] = useState<'text' | 'checkbox'>('text')

  useEffect(() => {
    if (!pdf.bytes) { setFields(null); return }
    PDFDocument.load(pdf.bytes).then(doc => {
      const list: Field[] = []
      for (const f of doc.getForm().getFields()) {
        const name = f.getName()
        if (f instanceof PDFTextField) list.push({ name, type: 'text', value: f.getText() ?? '', multiline: f.isMultiline() })
        else if (f instanceof PDFCheckBox) list.push({ name, type: 'check', value: f.isChecked() })
        else if (f instanceof PDFDropdown || f instanceof PDFOptionList) list.push({ name, type: 'select', value: f.getSelected()[0] ?? '', options: f.getOptions() })
        else if (f instanceof PDFRadioGroup) list.push({ name, type: 'radio', value: f.getSelected() ?? '', options: f.getOptions() })
      }
      setFields(list)
      setMode(list.length ? 'fill' : 'add')
    }).catch(() => setFields([]))
  }, [pdf.bytes])

  const set = (i: number, value: string | boolean) => setFields(f => f!.map((x, k) => k === i ? { ...x, value } : x))

  const save = () => job.run(async () => {
    const doc = await PDFDocument.load(pdf.bytes!)
    const form = doc.getForm()
    for (const f of fields ?? []) {
      try {
        if (f.type === 'text') form.getTextField(f.name).setText(String(f.value))
        else if (f.type === 'check') f.value ? form.getCheckBox(f.name).check() : form.getCheckBox(f.name).uncheck()
        else if (f.type === 'select' && f.value) { const fl = form.getField(f.name); (fl as PDFDropdown | PDFOptionList).select(String(f.value)) }
        else if (f.type === 'radio' && f.value) form.getRadioGroup(f.name).select(String(f.value))
      } catch { /* skip fields that can't be set */ }
    }
    await applyItems(doc, items)
    if (flatten) form.flatten()
    return [{ name: `${baseName(pdf.file!.name)}-${flatten ? 'filled' : 'form'}.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); pdf.clear(); setItems([]) }} />
  if (!pdf.doc) return <div className="stack"><FileDrop accept="application/pdf,.pdf" onFiles={f => { setItems([]); pdf.load(f[0]) }} /><ErrorNote error={pdf.error} /></div>

  return (
    <div className="stack">
      <div className="panel stack">
        <div className="seg">
          <button className={mode === 'fill' ? 'on' : ''} onClick={() => setMode('fill')}>Fill in form ({fields?.length ?? 0} fields)</button>
          <button className={mode === 'add' ? 'on' : ''} onClick={() => setMode('add')}>Add new fields ({items.length})</button>
        </div>
        {mode === 'fill' && (fields?.length ? (
          <div className="grid-2">
            {fields.map((f, i) => (
              <label key={f.name} className={f.type === 'check' ? 'check' : 'field'}>
                {f.type === 'check' ? <><input type="checkbox" checked={!!f.value} onChange={e => set(i, e.target.checked)} /> {f.name}</> : <>
                  {f.name}
                  {f.type === 'text' && (f.multiline ? <textarea className="input" rows={3} value={String(f.value)} onChange={e => set(i, e.target.value)} /> : <input className="input" value={String(f.value)} onChange={e => set(i, e.target.value)} />)}
                  {(f.type === 'select' || f.type === 'radio') && <select className="select" value={String(f.value)} onChange={e => set(i, e.target.value)}><option value="">—</option>{f.options!.map(o => <option key={o}>{o}</option>)}</select>}
                </>}
              </label>
            ))}
          </div>
        ) : <div className="note">This PDF has no fillable fields. Switch to “Add new fields” to create some, or use Edit PDF to type on it.</div>)}
        {mode === 'add' && <div className="row">
          <button className={`btn btn-sm ${addKind === 'text' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAddKind('text')}><TextCursorInput size={16} /> Text field</button>
          <button className={`btn btn-sm ${addKind === 'checkbox' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setAddKind('checkbox')}><SquareCheck size={16} /> Checkbox</button>
          <span className="status">Tap the page to place a field, then drag and resize it.</span>
        </div>}
        <label className="check"><input type="checkbox" checked={flatten} onChange={e => setFlatten(e.target.checked)} /> Lock the form after saving (answers can't be changed)</label>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={save}>Save PDF</button></div>
      </div>
      {job.busy && <Progress />}
      {mode === 'add' && <div className="panel">
        <PageEditor doc={pdf.doc} page={page} setPage={p => { setPage(p); setSel(null) }} items={items} setItems={setItems} selected={sel} setSelected={setSel}
          render={(it, s) => <ItemView item={it} scalePx={s} />}
          onPlace={(x, y): EditorItem<EditData> => addKind === 'text'
            ? { id: newId(), page, x, y, w: 0.3, h: 0.028, data: { kind: 'field', field: 'text', name: `text_${items.length + 1}` } }
            : { id: newId(), page, x, y, w: 0.025, h: 0.018, data: { kind: 'field', field: 'checkbox', name: `check_${items.length + 1}` } }} />
      </div>}
    </div>
  )
}

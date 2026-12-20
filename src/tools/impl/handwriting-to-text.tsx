import { useEffect, useState } from 'react'
import { Copy, Download, FileText } from 'lucide-react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { downloadBlob } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { HW_MODEL_SIZE, handwritingReady, loadHandwriting, readHandwriting } from '../../lib/handwriting'
import { getOcr, recognize } from '../../lib/ocr'
import { textToDocx } from '../../lib/docxOut'

type Mode = 'hand' | 'print'

export default function HandwritingToText() {
  const [files, setFiles] = useState<File[]>([])
  const [mode, setMode] = useState<Mode>('hand')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const [ready, setReady] = useState<boolean | null>(null)
  const [dl, setDl] = useState<{ v: number; label: string } | null>(null)
  const job = useJob()
  useEffect(() => { handwritingReady().then(setReady) }, [])
  const download = async () => {
    setDl({ v: 0, label: 'Starting download…' })
    try { await loadHandwriting((v, label) => setDl({ v: v / 0.5, label })); setReady(true) } catch { job.setError('The download stopped. Check your connection and try again.') }
    setDl(null)
  }

  const go = () => job.run(async p => {
    const parts: string[] = []
    const ocr = mode === 'print' ? await getOcr(['eng'], p) : null
    try {
      for (let i = 0; i < files.length; i++) {
        const bmp = await decodeImage(files[i])
        const c = bitmapToCanvas(bmp, 2400, '#fff'); bmp.close()
        const step = (v: number, l: string) => p((i + v) / files.length, files.length > 1 ? `Photo ${i + 1}: ${l}` : l)
        if (ocr) { step(0.3, 'Reading text…'); parts.push((await recognize(ocr, c)).text) }
        else parts.push(await readHandwriting(c, step))
      }
    } finally { /* keep the OCR engine loaded */ }
    const t = parts.join('\n\n').trim()
    if (!t) throw new Error('No writing was found. Try a clearer, well-lit photo taken straight from above.')
    setText(t)
  })

  if (text) return (
    <div className="panel stack">
      <div className="note">Check the text — handwriting AI can misread messy words. You can correct it right here.</div>
      <textarea className="text-out" style={{ fontFamily: 'var(--font)', fontSize: 15 }} value={text} onChange={e => setText(e.target.value)} />
      <div className="row">
        <button className="btn btn-primary" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}><Copy size={17} /> {copied ? 'Copied!' : 'Copy text'}</button>
        <button className="btn btn-outline" onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), 'handwriting.txt')}><Download size={17} /> .txt</button>
        <button className="btn btn-outline" onClick={async () => downloadBlob(await textToDocx(text), 'handwriting.docx')}><FileText size={17} /> Word (.docx)</button>
        <button className="btn btn-outline" onClick={() => { setText(''); setFiles([]); job.reset() }}>Start over</button>
      </div>
    </div>
  )
  if (!files.length) return (
    <div className="stack">
      <FileDrop accept={IMAGE_ACCEPT} multiple camera onFiles={setFiles} hint="Photos of handwritten notes, letters or forms. Take them straight from above in good light." />
      {ready ? <div className="note">✓ The handwriting AI is on this device and works offline.</div> : (
        <div className="note stack" style={{ gap: 8 }}>
          <span>Handwriting is read by an AI model (about {HW_MODEL_SIZE}) that downloads once and then works offline. On mobile data, download it on Wi‑Fi first.</span>
          {dl ? <><span>{dl.label}</span><div className="progress"><div style={{ width: `${Math.round(Math.min(1, dl.v) * 100)}%` }} /></div></>
            : <div><button className="btn btn-sm btn-outline" onClick={download}>Download the handwriting AI now</button></div>}
        </div>
      )}
      <ErrorNote error={job.error} />
      <div className="status">Works best with neat English handwriting on plain or lined paper.</div>
    </div>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} reorder />
        <div className="seg">
          <button className={mode === 'hand' ? 'on' : ''} onClick={() => setMode('hand')}>Handwriting</button>
          <button className={mode === 'print' ? 'on' : ''} onClick={() => setMode('print')}>Printed or typed text</button>
        </div>
        {mode === 'print' && <div className="status">For printed text, regular OCR is faster and more accurate.</div>}
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to text</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { openPdf, pageText } from '../../lib/pdf'
import { readBytes } from '../../lib/files'

type Part = { value: string; added?: boolean; removed?: boolean }

async function textOf(f: File, p: (v: number) => void) {
  const doc = await openPdf(await readBytes(f))
  const pages: string[] = []
  for (let i = 1; i <= doc.numPages; i++) { p(i / doc.numPages); pages.push(await pageText(await doc.getPage(i))) }
  doc.loadingTask.destroy()
  return pages.join('\n\n')
}

export default function ComparePdf() {
  const [a, setA] = useState<File | null>(null)
  const [b, setB] = useState<File | null>(null)
  const [parts, setParts] = useState<Part[] | null>(null)
  const job = useJob()

  const compare = () => job.run(async p => {
    const ta = await textOf(a!, v => p(v * 0.45, 'Reading first PDF…'))
    const tb = await textOf(b!, v => p(0.45 + v * 0.45, 'Reading second PDF…'))
    if (!ta.trim() && !tb.trim()) throw new Error('No text found. If these are scans, run OCR PDF on them first.')
    p(0.95, 'Comparing…')
    const { diffWordsWithSpace } = await import('diff')
    setParts(diffWordsWithSpace(ta, tb))
  })

  const added = parts?.filter(x => x.added).reduce((n, x) => n + x.value.trim().split(/\s+/).filter(Boolean).length, 0) ?? 0
  const removed = parts?.filter(x => x.removed).reduce((n, x) => n + x.value.trim().split(/\s+/).filter(Boolean).length, 0) ?? 0

  return (
    <div className="stack">
      <div className="grid-2">
        <div className="stack"><strong>Original</strong>{a ? <div className="file-item"><span className="name">{a.name}</span><button className="btn btn-sm btn-outline" onClick={() => { setA(null); setParts(null) }}>Change</button></div> : <FileDrop accept="application/pdf,.pdf" label="Original PDF" onFiles={f => setA(f[0])} />}</div>
        <div className="stack"><strong>New version</strong>{b ? <div className="file-item"><span className="name">{b.name}</span><button className="btn btn-sm btn-outline" onClick={() => { setB(null); setParts(null) }}>Change</button></div> : <FileDrop accept="application/pdf,.pdf" label="New PDF" onFiles={f => setB(f[0])} />}</div>
      </div>
      <ErrorNote error={job.error} />
      <div><button className="btn btn-primary btn-lg" disabled={!a || !b || job.busy} onClick={compare}>Compare</button></div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
      {parts && (
        <div className="panel stack">
          <div className="row">
            <span className="status"><ins style={{ background: 'color-mix(in srgb, var(--ok) 25%, transparent)', textDecoration: 'none', padding: '0 4px' }}>{added} words added</ins></span>
            <span className="status"><del style={{ background: 'color-mix(in srgb, var(--danger) 25%, transparent)', padding: '0 4px' }}>{removed} words removed</del></span>
            {!added && !removed && <span className="status">The text is identical.</span>}
          </div>
          <div className="diff-wrap">
            <div className="diff-col"><strong>Original</strong>{'\n'}{parts.filter(x => !x.added).map((x, i) => x.removed ? <del key={i}>{x.value}</del> : <span key={i}>{x.value}</span>)}</div>
            <div className="diff-col"><strong>New version</strong>{'\n'}{parts.filter(x => !x.removed).map((x, i) => x.added ? <ins key={i}>{x.value}</ins> : <span key={i}>{x.value}</span>)}</div>
          </div>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, formatBytes, pdfBlob, readBytes, type OutFile } from '../../lib/files'
import { useWarmQpdf } from '../../lib/qpdf'
import { compressPdf, PDF_LEVELS as LEVELS, type PdfLevel as Level } from '../../lib/compressPdf'
import { HQ } from '../../lib/platform'

export default function CompressPdf() {
  useWarmQpdf()
  const [files, setFiles] = useState<File[]>([])
  const [level, setLevel] = useState<Level>('recommended')
  const job = useJob()

  const go = () => job.run(async p => {
    const out: OutFile[] = []
    let before = 0, after = 0
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Compressing ${files[i].name}…`)
      const b = await compressPdf(await readBytes(files[i]), level, (v, l) => p((i + v) / files.length, l ? `${files[i].name}: ${l}` : undefined))
      before += files[i].size; after += b.length
      out.push({ name: `${baseName(files[i].name)}-compressed.pdf`, blob: pdfBlob(b) })
    }
    const saved = before - after
    job.setNote(saved > 0
      ? `Reduced from ${formatBytes(before)} to ${formatBytes(after)} — ${Math.round((saved / before) * 100)}% smaller.`
      : `This file is already well compressed. Try “Strong” or “Maximum” for a smaller file.`)
    return out
  })

  if (job.results.length) return <Result files={job.results} note={job.note} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return <FileDrop accept="application/pdf,.pdf" multiple onFiles={setFiles} />
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        <div className="grid-2">
          {(Object.keys(LEVELS) as Level[]).map(l => (
            <label key={l} className={`file-item`} style={{ cursor: 'pointer', outline: level === l ? '2px solid var(--brand)' : undefined }}>
              <input type="radio" name="lvl" checked={level === l} onChange={() => setLevel(l)} style={{ accentColor: 'var(--brand)' }} />
              <span><strong>{LEVELS[l].label}</strong><br /><span className="status">{LEVELS[l].hint}</span></span>
            </label>
          ))}
        </div>
        <div className="status">{HQ ? 'Uses MozJPEG and Ghostscript, built into this app.' : 'Photos are re-encoded with MozJPEG, so they look the same at a fraction of the size. Text stays sharp.'}</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Compress {files.length > 1 ? `${files.length} PDFs` : 'PDF'}</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

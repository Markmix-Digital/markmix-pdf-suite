import { useState } from 'react'
import { FileDrop } from './FileDrop'
import { FileList } from './FileList'
import { Result, Progress, ErrorNote } from './Result'
import { useJob } from './useJob'
import { baseName, pdfBlob, type OutFile } from '../lib/files'

type Kind = 'docx' | 'xlsx' | 'pptx'
const ACCEPT: Record<Kind, string> = {
  docx: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'
}
const NAME: Record<Kind, string> = { docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' }

export function OfficeToPdf({ kind }: { kind: Kind }) {
  const [files, setFiles] = useState<File[]>([])
  const [grid, setGrid] = useState(true)
  const job = useJob()

  const go = () => job.run(async p => {
    const office = await import('../lib/office')
    const out: OutFile[] = []
    for (let i = 0; i < files.length; i++) {
      const step = (v: number, l?: string) => p((i + v) / files.length, `${files[i].name}: ${l ?? 'converting…'}`)
      const bytes = kind === 'docx' ? await office.docxToPdf(files[i], step) : kind === 'xlsx' ? await office.xlsxToPdf(files[i], step, { gridlines: grid }) : await office.pptxToPdf(files[i], step)
      out.push({ name: `${baseName(files[i].name)}.pdf`, blob: pdfBlob(bytes) })
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return (
    <div className="stack">
      <FileDrop accept={ACCEPT[kind]} multiple onFiles={setFiles} hint={`${NAME[kind]} files (.${kind}). Converted on your device — nothing is uploaded.`} />
      {kind !== 'xlsx' && <div className="note">Older .{kind.slice(0, 3)} files aren't supported yet — open and save them as .{kind} first.</div>}
    </div>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        {kind === 'xlsx' && <label className="check"><input type="checkbox" checked={grid} onChange={e => setGrid(e.target.checked)} /> Show cell gridlines</label>}
        <div className="note">This fast in-browser converter handles most everyday files well. Very complex layouts, special fonts or animations may look a little different from {NAME[kind]}.</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to PDF</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

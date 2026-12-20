import { useState } from 'react'
import { PDFDocument } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { FileList } from '../../components/FileList'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { pdfBlob, readBytes } from '../../lib/files'

export default function MergePdf() {
  const [files, setFiles] = useState<File[]>([])
  const job = useJob()

  const merge = () => job.run(async p => {
    const out = await PDFDocument.create()
    for (let i = 0; i < files.length; i++) {
      p(i / files.length, `Adding ${files[i].name}…`); await tick()
      let src: PDFDocument
      try { src = await PDFDocument.load(await readBytes(files[i]), { ignoreEncryption: true }) }
      catch { throw new Error(`${files[i].name} could not be read. Try Repair PDF on it first.`) }
      if (src.isEncrypted) throw new Error(`${files[i].name} is password protected. Unlock it first.`)
      const pages = await out.copyPages(src, src.getPageIndices())
      pages.forEach(pg => out.addPage(pg))
    }
    p(1, 'Saving…')
    return [{ name: 'merged.pdf', blob: pdfBlob(await out.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  return (
    <div className="stack">
      {files.length === 0 ? (
        <FileDrop accept="application/pdf,.pdf" multiple onFiles={f => setFiles(f)} />
      ) : (
        <div className="panel stack">
          <div className="status">Put the files in the order you want, then merge.</div>
          <FileList files={files} onChange={setFiles} reorder />
          <FileDrop accept="application/pdf,.pdf" multiple label="Add more PDFs" hint="Drop or choose more files" onFiles={f => setFiles(x => [...x, ...f])} />
          <ErrorNote error={job.error} />
          <div><button className="btn btn-primary btn-lg" disabled={files.length < 2 || job.busy} onClick={merge}>Merge {files.length} PDFs</button></div>
          {files.length < 2 && <div className="status">Add at least 2 PDFs.</div>}
        </div>
      )}
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

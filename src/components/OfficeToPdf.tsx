import { useEffect, useState } from 'react'
import { FileDrop } from './FileDrop'
import { FileList } from './FileList'
import { Result, Progress, ErrorNote } from './Result'
import { useJob } from './useJob'
import { baseName, pdfBlob, type OutFile } from '../lib/files'
import { libreOfficeAvailable, libreOfficeState, officeToPdf, onLibreOfficeState, warmLibreOffice } from '../lib/libreoffice'

type Kind = 'docx' | 'xlsx' | 'pptx'
const ACCEPT: Record<Kind, string> = {
  docx: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'
}
// With LibreOffice (apps) the older formats and OpenDocument files work too.
const ACCEPT_HQ: Record<Kind, string> = {
  docx: `${ACCEPT.docx},.doc,.odt,.rtf,application/msword`,
  xlsx: `${ACCEPT.xlsx},.xls,.ods,.csv,application/vnd.ms-excel`,
  pptx: `${ACCEPT.pptx},.ppt,.odp,application/vnd.ms-powerpoint`
}
const NAME: Record<Kind, string> = { docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' }

export function OfficeToPdf({ kind }: { kind: Kind }) {
  const [files, setFiles] = useState<File[]>([])
  const [grid, setGrid] = useState(true)
  const job = useJob()
  const hq = libreOfficeAvailable()
  const [lo, setLo] = useState(libreOfficeState())
  useEffect(() => { warmLibreOffice(); return onLibreOfficeState(setLo) }, [])

  const go = () => job.run(async p => {
    const office = await import('../lib/office')
    const out: OutFile[] = []
    for (let i = 0; i < files.length; i++) {
      const step = (v: number, l?: string) => p((i + v) / files.length, `${files[i].name}: ${l ?? 'converting…'}`)
      let bytes: Uint8Array | null = null
      if (libreOfficeAvailable()) {
        // Formats only LibreOffice can read may wait for it to start; others don't wait long.
        const onlyLo = !/\.(docx|xlsx|pptx)$/i.test(files[i].name)
        try { bytes = await officeToPdf(files[i], step, onlyLo ? 600_000 : 20_000) } catch (e) { console.warn('LibreOffice not used, using the built-in converter', e) }
      }
      if (!bytes && !/\.(docx|xlsx|pptx)$/i.test(files[i].name)) throw new Error(`${files[i].name}: this format needs LibreOffice, which could not start on this device.`)
      bytes ??= kind === 'docx' ? await office.docxToPdf(files[i], step) : kind === 'xlsx' ? await office.xlsxToPdf(files[i], step, { gridlines: grid }) : await office.pptxToPdf(files[i], step)
      out.push({ name: `${baseName(files[i].name)}.pdf`, blob: pdfBlob(bytes) })
    }
    return out
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFiles([]) }} />
  if (!files.length) return (
    <div className="stack">
      <FileDrop accept={hq ? ACCEPT_HQ[kind] : ACCEPT[kind]} multiple onFiles={setFiles} hint={hq ? `${NAME[kind]} and OpenDocument files. Converted on your device with LibreOffice.` : `${NAME[kind]} files (.${kind}). Converted on your device — nothing is uploaded.`} />
      {!hq && kind !== 'xlsx' && <div className="note">Older .{kind.slice(0, 3)} files aren't supported yet — open and save them as .{kind} first.</div>}
    </div>
  )
  return (
    <div className="stack">
      <div className="panel stack">
        <FileList files={files} onChange={setFiles} />
        {kind === 'xlsx' && <label className="check"><input type="checkbox" checked={grid} onChange={e => setGrid(e.target.checked)} /> Show cell gridlines</label>}
        {hq ? <div className="note">{lo === 'ready' ? 'Converted with LibreOffice, built into this app: layouts, fonts and tables come out just like the original.'
          : lo === 'failed' ? 'LibreOffice could not start on this computer, so the fast built-in converter is used.'
          : 'LibreOffice (best quality) is starting in the background. If it isn’t ready in a few seconds, the fast built-in converter is used instead.'}</div> : <div className="note">This fast in-browser converter handles most everyday files well. Very complex layouts, special fonts or animations may look a little different from {NAME[kind]}. For a perfect copy, use the Windows, Mac, Linux or Android app.</div>}
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy} onClick={go}>Convert to PDF</button></div>
      </div>
      {job.busy && <Progress value={job.progress} label={job.label} />}
    </div>
  )
}

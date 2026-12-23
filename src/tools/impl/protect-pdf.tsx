import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, pdfBlob, readBytes } from '../../lib/files'
import { runQpdf, useWarmQpdf } from '../../lib/qpdf'

function randomPassword() {
  const a = new Uint8Array(24)
  crypto.getRandomValues(a)
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('')
}

export default function ProtectPdf() {
  useWarmQpdf()
  const [file, setFile] = useState<File | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [print, setPrint] = useState(true)
  const [copy, setCopy] = useState(true)
  const [edit, setEdit] = useState(true)
  const job = useJob()

  const go = () => job.run(async p => {
    if (pw.length < 4) throw new Error('Use a password with at least 4 characters.')
    if (pw !== pw2) throw new Error('The two passwords don’t match.')
    const restricted = !print || !copy || !edit
    const owner = restricted ? randomPassword() : pw
    const args = ['--encrypt', pw, owner, '256',
      `--print=${print ? 'full' : 'none'}`, `--extract=${copy ? 'y' : 'n'}`, `--modify=${edit ? 'all' : 'none'}`,
      '--', '/in.pdf', '/out.pdf']
    p(0.15, 'Reading the PDF…'); await tick()
    const bytes = await readBytes(file!)
    p(0.4, 'Locking it with 256-bit AES encryption…'); await tick()
    const out = await runQpdf(args, { '/in.pdf': bytes })
    p(0.95, 'Done, preparing your file…')
    return [{ name: `${baseName(file!.name)}-protected.pdf`, blob: pdfBlob(out) }]
  })

  if (job.results.length) return <Result files={job.results} note="Keep your password safe — without it, nobody (including us) can open this file." onReset={() => { job.reset(); setFile(null); setPw(''); setPw2('') }} />
  if (!file) return <FileDrop accept="application/pdf,.pdf" onFiles={f => setFile(f[0])} />
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => setFile(null)}>Change</button></div>
        <div className="grid-2">
          <label className="field">Password<input className="input" type="password" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} /></label>
          <label className="field">Repeat password<input className="input" type="password" autoComplete="new-password" value={pw2} onChange={e => setPw2(e.target.value)} /></label>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <strong style={{ fontSize: 14 }}>After opening, people can:</strong>
          <label className="check"><input type="checkbox" checked={print} onChange={e => setPrint(e.target.checked)} /> Print</label>
          <label className="check"><input type="checkbox" checked={copy} onChange={e => setCopy(e.target.checked)} /> Copy text and images</label>
          <label className="check"><input type="checkbox" checked={edit} onChange={e => setEdit(e.target.checked)} /> Edit and fill forms</label>
        </div>
        <div className="note">Encrypted with AES-256, the strongest PDF encryption.</div>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy || !pw} onClick={go}>Protect PDF</button></div>
      </div>
      {job.busy && <Progress />}
    </div>
  )
}

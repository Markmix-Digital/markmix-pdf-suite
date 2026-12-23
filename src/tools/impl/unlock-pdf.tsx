import { useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob, tick } from '../../components/useJob'
import { baseName, pdfBlob, readBytes } from '../../lib/files'
import { runQpdf, useWarmQpdf } from '../../lib/qpdf'
import { openPdf, PasswordError } from '../../lib/pdf'

export default function UnlockPdf() {
  useWarmQpdf()
  const [file, setFile] = useState<File | null>(null)
  const [pw, setPw] = useState('')
  const [needPw, setNeedPw] = useState(false)
  const job = useJob()

  const go = (f: File, password: string) => job.run(async p => {
    p(0.1, 'Reading the PDF…'); await tick()
    const bytes = await readBytes(f)
    p(0.3, 'Checking the password…'); await tick()
    // Check the password with pdf.js first, so we can give a clear message.
    try {
      const d = await openPdf(bytes, password || undefined)
      d.loadingTask.destroy()
    } catch (e) {
      if (e instanceof PasswordError) {
        setNeedPw(true)
        throw new Error(password ? 'That password is not correct. Try again.' : 'This PDF needs its password to open. Enter it below.')
      }
      throw e
    }
    p(0.55, 'Removing the password…'); await tick()
    const out = await runQpdf([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'], { '/in.pdf': bytes })
    return [{ name: `${baseName(f.name)}-unlocked.pdf`, blob: pdfBlob(out) }]
  })

  if (job.results.length) return <Result files={job.results} note="The password has been removed. Anyone with this file can now open it." onReset={() => { job.reset(); setFile(null); setPw(''); setNeedPw(false) }} />
  if (!file) return <FileDrop accept="application/pdf,.pdf" onFiles={f => { setFile(f[0]); go(f[0], '') }} />
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => { setFile(null); setNeedPw(false); job.reset() }}>Change</button></div>
        <ErrorNote error={job.error} />
        {needPw && <>
          <label className="field">PDF password<input className="input" type="password" autoComplete="off" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && pw && go(file, pw)} /></label>
          <div><button className="btn btn-primary btn-lg" disabled={!pw || job.busy} onClick={() => go(file, pw)}>Unlock PDF</button></div>
          <div className="note">Only unlock files you own or have permission to open. This tool removes a password you know — it does not crack passwords.</div>
        </>}
      </div>
      {job.busy && <Progress />}
    </div>
  )
}

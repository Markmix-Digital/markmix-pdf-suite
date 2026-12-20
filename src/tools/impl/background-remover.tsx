import { useEffect, useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { BeforeAfter } from '../../components/BeforeAfter'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { BG_MODEL_SIZE, flattenOn, removeBackground } from '../../lib/bgremove'

const BGS = [['transparent', 'Transparent'], ['#FFFFFF', 'White'], ['#000000', 'Black'], ['#2F6FD6', 'Blue'], ['#E7EEF7', 'Light blue'], ['#D32F2F', 'Red']] as const

export default function BackgroundRemover() {
  const [file, setFile] = useState<File | null>(null)
  const [before, setBefore] = useState('')
  const [cut, setCut] = useState<Blob | null>(null)
  const [cutUrl, setCutUrl] = useState('')
  const [bg, setBg] = useState<string>('transparent')
  const [custom, setCustom] = useState('#FFD54F')
  const [out, setOut] = useState<OutFile[]>([])
  const job = useJob()

  useEffect(() => () => { before && URL.revokeObjectURL(before); cutUrl && URL.revokeObjectURL(cutUrl) }, [before, cutUrl])

  const start = (f: File) => {
    setFile(f)
    job.run(async p => {
      p(0.02, 'Opening image…')
      const bmp = await decodeImage(f)
      const c = bitmapToCanvas(bmp, 2500); bmp.close()
      const src = await canvasToBlob(c, 'image/png')
      setBefore(URL.createObjectURL(src))
      const res = await removeBackground(src, p)
      setCut(res); setCutUrl(URL.createObjectURL(res))
    })
  }

  const download = async () => {
    if (!cut || !file) return
    const name = baseName(file.name)
    const blob = bg === 'transparent' ? cut : await canvasToBlob(await flattenOn(cut, bg === 'custom' ? custom : bg), 'image/jpeg', 0.95)
    setOut([{ name: `${name}-${bg === 'transparent' ? 'no-bg.png' : 'new-bg.jpg'}`, blob }])
  }

  if (out.length) return <Result files={out} onReset={() => { setOut([]); setFile(null); setCut(null); job.reset() }} />
  if (!file) return (
    <div className="stack">
      <FileDrop accept={IMAGE_ACCEPT} camera onFiles={f => start(f[0])} />
      <div className="note">The AI model (about {BG_MODEL_SIZE}) downloads the first time you use this tool, then works offline. Your photo never leaves your device.</div>
    </div>
  )
  return (
    <div className="stack">
      {job.busy && <Progress value={job.progress} label={job.label || 'Working…'} />}
      <ErrorNote error={job.error} />
      {cut && <div className="panel stack">
        <div style={{ background: bg === 'transparent' ? undefined : bg === 'custom' ? custom : bg, borderRadius: 12 }}>
          <BeforeAfter before={before} after={cutUrl} />
        </div>
        <div className="field">New background
          <div className="row">
            {BGS.map(([v, l]) => <button key={v} className={`btn btn-sm ${bg === v ? 'btn-primary' : 'btn-outline'}`} onClick={() => setBg(v)}>{l}</button>)}
            <label className={`btn btn-sm ${bg === 'custom' ? 'btn-primary' : 'btn-outline'}`}>Custom <input type="color" value={custom} onChange={e => { setCustom(e.target.value); setBg('custom') }} style={{ width: 26, height: 22, border: 0, background: 'none' }} /></label>
          </div>
        </div>
        <div className="row"><button className="btn btn-primary btn-lg" onClick={download}>Save image</button><button className="btn btn-outline" onClick={() => { setFile(null); setCut(null) }}>Use another photo</button></div>
      </div>}
    </div>
  )
}

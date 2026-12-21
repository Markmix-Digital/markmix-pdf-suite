import { useEffect, useState } from 'react'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { BeforeAfter } from '../../components/BeforeAfter'
import { useJob } from '../../components/useJob'
import { baseName, canvasToBlob, type OutFile } from '../../lib/files'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'
import { DESKTOP } from '../../lib/platform'
import { BG_SIZES, flattenOn, preloadPeopleModel, removeBackground, type BgMode } from '../../lib/bgremove'

const BGS = [['transparent', 'Transparent'], ['#FFFFFF', 'White'], ['#000000', 'Black'], ['#2F6FD6', 'Blue'], ['#E7EEF7', 'Light blue'], ['#D32F2F', 'Red']] as const

export default function BackgroundRemover() {
  const [file, setFile] = useState<File | null>(null)
  const [before, setBefore] = useState('')
  const [cut, setCut] = useState<Blob | null>(null)
  const [cutUrl, setCutUrl] = useState('')
  const [bg, setBg] = useState<string>('transparent')
  const [custom, setCustom] = useState('#FFD54F')
  const [out, setOut] = useState<OutFile[]>([])
  const [mode, setMode] = useState<BgMode>('people')
  const [src, setSrc] = useState<Blob | null>(null)
  const job = useJob()

  // On a good connection, get the small portrait model ready while the visitor picks a photo.
  useEffect(() => {
    const c = (navigator as any).connection
    if (!c?.saveData && !/2g/.test(c?.effectiveType ?? '')) preloadPeopleModel()
  }, [])

  useEffect(() => () => { before && URL.revokeObjectURL(before); cutUrl && URL.revokeObjectURL(cutUrl) }, [before, cutUrl])

  const cutOut = (image: Blob, m: BgMode) => job.run(async p => {
    setCut(null)
    const res = await removeBackground(image, p, m)
    setCut(res); setCutUrl(URL.createObjectURL(res))
  })
  const start = async (f: File) => {
    setFile(f)
    const bmp = await decodeImage(f)
    const c = bitmapToCanvas(bmp, 2500); bmp.close()
    const image = await canvasToBlob(c, 'image/png')
    setSrc(image); setBefore(URL.createObjectURL(image))
    cutOut(image, mode)
  }

  const download = async () => {
    if (!cut || !file) return
    const name = baseName(file.name)
    const blob = bg === 'transparent' ? cut : await canvasToBlob(await flattenOn(cut, bg === 'custom' ? custom : bg), 'image/jpeg', 0.95)
    setOut([{ name: `${name}-${bg === 'transparent' ? 'no-bg.png' : 'new-bg.jpg'}`, blob }])
  }

  if (out.length) return <Result files={out} onReset={() => { setOut([]); setFile(null); setCut(null); setSrc(null); job.reset() }} />
  if (!file) return (
    <div className="stack">
      <div className="seg">
        <button className={mode === 'people' ? 'on' : ''} onClick={() => setMode('people')}>People (fast)</button>
        <button className={mode === 'objects' ? 'on' : ''} onClick={() => setMode('objects')}>Products & objects</button>
      </div>
      <FileDrop accept={IMAGE_ACCEPT} camera onFiles={f => start(f[0])} />
      <div className="note">{mode === 'people' ? 'Best for portraits, selfies and passport photos.' : 'Best for products, animals and other things.'} {DESKTOP ? 'The AI is built into this app and works offline.' : `The AI (about ${BG_SIZES[mode]}) downloads once, then works offline.`} Your photo never leaves your device.</div>
    </div>
  )
  return (
    <div className="stack">
      {job.busy && <Progress value={job.progress} label={job.label || 'Working…'} />}
      <ErrorNote error={job.error} />
      {src && !job.busy && (
        <div className="row">
          <span className="status">Not quite right?</span>
          <button className="btn btn-sm btn-outline" onClick={() => { const m: BgMode = mode === 'people' ? 'objects' : 'people'; setMode(m); cutOut(src, m) }}>
            Try the {mode === 'people' ? 'products & objects' : 'people'} AI{mode === 'people' && !DESKTOP ? ` (${BG_SIZES.objects})` : ''}
          </button>
        </div>
      )}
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

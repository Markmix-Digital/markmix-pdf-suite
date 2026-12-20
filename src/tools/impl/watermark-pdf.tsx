import { useState } from 'react'
import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import { FileDrop } from '../../components/FileDrop'
import { Result, Progress, ErrorNote } from '../../components/Result'
import { useJob } from '../../components/useJob'
import { baseName, parseRanges, pdfBlob, readBytes } from '../../lib/files'
import { displaySize, hexToRgb01, toMedia } from '../../lib/pdfdraw'
import { IMAGE_ACCEPT, decodeImage, bitmapToCanvas } from '../../lib/image'

type Kind = 'text' | 'image'
type Layout = 'center' | 'tiled'

export default function WatermarkPdf() {
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<Kind>('text')
  const [text, setText] = useState('CONFIDENTIAL')
  const [img, setImg] = useState<File | null>(null)
  const [size, setSize] = useState(54)
  const [imgScale, setImgScale] = useState(40)
  const [color, setColor] = useState('#C62D3E')
  const [opacity, setOpacity] = useState(25)
  const [angle, setAngle] = useState(45)
  const [layout, setLayout] = useState<Layout>('center')
  const [pages, setPages] = useState('')
  const job = useJob()

  const go = () => job.run(async () => {
    const doc = await PDFDocument.load(await readBytes(file!))
    const font = await doc.embedFont(StandardFonts.HelveticaBold)
    const c = hexToRgb01(color)
    let image: Awaited<ReturnType<typeof doc.embedPng>> | null = null
    if (kind === 'image') {
      if (!img) throw new Error('Choose an image for the watermark.')
      const bmp = await decodeImage(img)
      const cv = bitmapToCanvas(bmp, 1600); bmp.close()
      image = await doc.embedPng(await (await new Promise<Blob>(r => cv.toBlob(b => r(b!), 'image/png'))).arrayBuffer())
    }
    const all = doc.getPages()
    const idx = pages.trim() ? new Set(parseRanges(pages, all.length).flat()) : null
    const op = opacity / 100
    all.forEach((pg, i) => {
      if (idx && !idx.has(i)) return
      const { width: W, height: H } = displaySize(pg)
      let w: number, h: number
      if (image) { w = (W * imgScale) / 100; h = (w * image.height) / image.width }
      else { w = font.widthOfTextAtSize(text, size); h = size * 0.72 }
      const rad = (angle * Math.PI) / 180
      const stamp = (cx: number, cy: number) => {
        // Rotate around the centre of the mark.
        const ox = cx - (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad)
        const oy = cy - (w / 2) * Math.sin(rad) - (h / 2) * Math.cos(rad)
        const p = toMedia(pg, ox, oy)
        const rot = degrees(angle + p.rotate)
        if (image) pg.drawImage(image, { x: p.x, y: p.y, width: w, height: h, opacity: op, rotate: rot })
        else pg.drawText(text, { x: p.x, y: p.y, size, font, color: rgb(c.r, c.g, c.b), opacity: op, rotate: rot })
      }
      if (layout === 'center') stamp(W / 2, H / 2)
      else {
        const sx = Math.max(w, 80) * 1.4, sy = Math.max(h, 40) * 3
        for (let y = sy / 2; y < H + sy; y += sy) for (let x = sx / 2; x < W + sx; x += sx) stamp(x, y)
      }
    })
    return [{ name: `${baseName(file!.name)}-watermarked.pdf`, blob: pdfBlob(await doc.save()) }]
  })

  if (job.results.length) return <Result files={job.results} onReset={() => { job.reset(); setFile(null) }} />
  if (!file) return <FileDrop accept="application/pdf,.pdf" onFiles={f => setFile(f[0])} />
  return (
    <div className="stack">
      <div className="panel stack">
        <div className="file-item"><span className="name">{file.name}</span><button className="btn btn-sm btn-outline" onClick={() => setFile(null)}>Change</button></div>
        <div className="seg">{(['text', 'image'] as Kind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'text' ? 'Text' : 'Image / logo'}</button>)}</div>
        {kind === 'text' ? (
          <div className="grid-2">
            <label className="field">Text<input className="input" value={text} onChange={e => setText(e.target.value)} /></label>
            <label className="field">Size<input className="input" type="number" min={8} max={200} value={size} onChange={e => setSize(+e.target.value || 54)} /></label>
            <label className="field">Colour<input className="input" type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
          </div>
        ) : (
          <div className="grid-2">
            <label className="field">Image<input className="input" type="file" accept={IMAGE_ACCEPT} onChange={e => setImg(e.target.files?.[0] ?? null)} /></label>
            <label className="field">Width: {imgScale}% of page<input type="range" min={5} max={100} value={imgScale} onChange={e => setImgScale(+e.target.value)} /></label>
          </div>
        )}
        <div className="grid-2">
          <label className="field">Opacity: {opacity}%<input type="range" min={5} max={100} value={opacity} onChange={e => setOpacity(+e.target.value)} /></label>
          <label className="field">Angle: {angle}°<input type="range" min={-90} max={90} value={angle} onChange={e => setAngle(+e.target.value)} /></label>
        </div>
        <div className="seg">{(['center', 'tiled'] as Layout[]).map(l => <button key={l} className={layout === l ? 'on' : ''} onClick={() => setLayout(l)}>{l === 'center' ? 'Once, centred' : 'Repeat across page'}</button>)}</div>
        <label className="field">Pages <span className="hint">Empty = all pages, or e.g. 1-3, 5</span><input className="input" value={pages} onChange={e => setPages(e.target.value)} placeholder="All pages" /></label>
        <ErrorNote error={job.error} />
        <div><button className="btn btn-primary btn-lg" disabled={job.busy || (kind === 'text' && !text.trim())} onClick={go}>Add watermark</button></div>
      </div>
      {job.busy && <Progress />}
    </div>
  )
}

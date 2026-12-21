// Built-in self-test (open #/selftest, or start the app with MX_SELFTEST=1). It runs every engine
// and AI model on small generated files, fully offline, and shows a pass/fail list. The release
// checks open it on Windows, macOS and Linux and keep a screenshot.
import { useEffect, useState } from 'react'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { HQ, DESKTOP } from '../lib/platform'

type Row = { name: string; ok?: boolean; detail?: string; ms?: number }

function photo(w = 640, h = 480) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#4a90d9'); grd.addColorStop(1, '#f4d03f')
  g.fillStyle = grd; g.fillRect(0, 0, w, h)
  g.fillStyle = '#7b4a2e'; g.beginPath(); g.ellipse(w / 2, h * 0.42, w * 0.13, h * 0.2, 0, 0, Math.PI * 2); g.fill()
  g.fillStyle = '#2c3e50'; g.fillRect(w * 0.3, h * 0.6, w * 0.4, h * 0.4)
  return c
}
function textCanvas(text: string, font = 'bold 56px sans-serif') {
  const c = document.createElement('canvas'); c.width = 900; c.height = 140
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; g.font = font; g.fillText(text, 30, 95)
  return c
}
const blobOf = (c: HTMLCanvasElement, type = 'image/png', q = 0.95) => new Promise<Blob>(r => c.toBlob(b => r(b!), type, q))
function wav(seconds = 2, rate = 44100) {
  const n = seconds * rate, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((i / rate) * 2 * Math.PI * 440) * 12000, true)
  return new File([buf], 'tone.wav', { type: 'audio/wav' })
}

const TESTS: [string, () => Promise<string>][] = [
  ['Engines can share memory (fast mode)', async () => {
    const d = `isolated: ${crossOriginIsolated}, SharedArrayBuffer: ${typeof SharedArrayBuffer}, WebAssembly threads: ${(() => { try { return new WebAssembly.Memory({ initial: 1, maximum: 2, shared: true } as any).buffer.constructor.name } catch (e: any) { return 'no (' + e.message + ')' } })()}`
    if (!crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') throw new Error(d); return d
  }],
  ['Save dialog', async () => { const t = (window as any).__TAURI__; if (!t?.dialog?.save || !t?.fs?.writeFile) throw new Error('not available'); return 'ready' }],
  ['qpdf (PDF engine)', async () => {
    const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); d.addPage().drawText('Markmix', { x: 50, y: 700, size: 30, font: f })
    const { runQpdf } = await import('../lib/qpdf'); const out = await runQpdf(['--object-streams=generate', '/in.pdf', '/out.pdf'], { '/in.pdf': await d.save() }); return `${out.length} bytes`
  }],
  ['Image compression (MozJPEG / OxiPNG)', async () => {
    const { shrinkImage } = await import('../lib/codec'); const b = new Uint8Array(await (await blobOf(photo(), 'image/jpeg', 1)).arrayBuffer())
    const r = await shrinkImage(b, 'image/jpeg', { quality: 0.85 }); if (!r) throw new Error('no saving'); return `${b.length} → ${r.bytes.byteLength} bytes`
  }],
  ['Ghostscript (PDF compression)', async () => {
    const d = await PDFDocument.create(); const img = await d.embedJpg(new Uint8Array(await (await blobOf(photo(2000, 1500), 'image/jpeg', 1)).arrayBuffer()))
    d.addPage([595, 842]).drawImage(img, { x: 0, y: 200, width: 595, height: 446 }); const pdf = await d.save()
    const { ghostscript } = await import('../lib/compressPdf'); const out = await ghostscript(pdf, ['-sDEVICE=pdfwrite', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-dQUIET', '-dPDFSETTINGS=/printer'])
    return `${pdf.length} → ${out.length} bytes`
  }],
  ['LibreOffice (Office to PDF)', async () => {
    const { Document, Packer, Paragraph, TextRun, ImageRun } = await import('docx')
    const png = new Uint8Array(await (await blobOf(photo(320, 240))).arrayBuffer())
    const doc = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun({ text: 'Markmix self-test', bold: true, size: 40 })] }), new Paragraph({ children: [new ImageRun({ data: png, type: 'png', transformation: { width: 320, height: 240 } } as any)] })] }] })
    const file = new File([await Packer.toBlob(doc)], 'selftest.docx')
    const { libreOfficeAvailable, officeToPdf } = await import('../lib/libreoffice'); if (!libreOfficeAvailable()) { if (/Linux/.test(navigator.userAgent) && !/Android|Chrome\//.test(navigator.userAgent)) return 'not included on Linux (built-in converter is used)'; throw new Error('not available on this device') }
    const t0 = performance.now(); const pdf = await officeToPdf(file, () => {}, 540_000); return `PDF ${pdf.length} bytes (incl. start-up ${Math.round((performance.now() - t0) / 1000)}s)`
  }],
  ['FFmpeg (video & audio)', async () => {
    const m = await import('../lib/media'); const r = await m.compressMedia(wav(), 'best', () => {}); if (!r) throw new Error('no output')
    return `${m.ffmpegEngine}, WAV → FLAC ${r.blob.size} bytes`
  }],
  ['OCR (text recognition)', async () => {
    const { getOcr, recognize } = await import('../lib/ocr'); const w = await getOcr(['eng']); const r = await recognize(w, textCanvas('MARKMIX SUITE 2026'))
    if (!/MARKMIX/i.test(r.text)) throw new Error(`read: ${r.text}`); return r.text
  }],
  ['AI: portrait cut-out (MODNet)', async () => {
    const { removeBackground } = await import('../lib/bgremove'); const out = await removeBackground(await blobOf(photo()), undefined, 'people'); return `PNG ${out.size} bytes`
  }],
  ['AI: object cut-out (ISNet)', async () => {
    const { removeBackground } = await import('../lib/bgremove'); const out = await removeBackground(await blobOf(photo()), undefined, 'objects'); return `PNG ${out.size} bytes`
  }],
  ['AI: handwriting (TrOCR)', async () => {
    const { readHandwriting } = await import('../lib/handwriting'); const t = await readHandwriting(textCanvas('hello world', 'italic 60px serif'), () => {}); if (!t.trim()) throw new Error('no text'); return t.slice(0, 40)
  }]
]

export default function SelfTest() {
  const [rows, setRows] = useState<Row[]>(TESTS.map(([name]) => ({ name })))
  const [done, setDone] = useState(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      for (let i = 0; i < TESTS.length; i++) {
        const t = performance.now()
        let ok = false, detail = ''
        try {
          detail = await Promise.race([TESTS[i][1](), new Promise<string>((_, rej) => setTimeout(() => rej(new Error('timed out')), 600_000))])
          ok = true
        } catch (e: any) { detail = e?.message || String(e) }
        if (!alive) return
        setRows(r => r.map((x, j) => (j === i ? { ...x, ok, detail, ms: Math.round(performance.now() - t) } : x)))
      }
      setDone(true)
    })()
    return () => { alive = false }
  }, [])
  const failed = rows.filter(r => r.ok === false).length
  useEffect(() => {
    if (!done) return
    const title = failed ? `SELFTEST: ${failed} FAILED` : 'SELFTEST: ALL PASSED'
    document.title = title
    // In the apps, also show it in the window title so the release check can read it.
    ;(window as any).__TAURI__?.window?.getCurrentWindow?.().setTitle(title).catch(() => {})
  }, [done, failed])
  return (
    <div className="container prose" style={{ maxWidth: 920 }}>
      <h1 style={{ fontSize: 26 }}>Self-test {done ? (failed ? `— ${failed} failed` : '— all passed ✓') : '— running…'}</h1>
      <p className="status">{DESKTOP ? 'App' : 'Website'} · {HQ ? 'high-quality engines' : 'web engines'} · {navigator.userAgent.match(/(Windows|Mac OS X|Android|Linux)/)?.[1] ?? ''} · {navigator.hardwareConcurrency} cores</p>
      <table className="size-table" style={{ fontSize: 15 }}>
        <tbody>{rows.map(r => (
          <tr key={r.name}>
            <td style={{ width: 28, color: r.ok ? 'var(--ok)' : r.ok === false ? '#d33' : 'var(--muted)', fontWeight: 800 }}>{r.ok ? '✓' : r.ok === false ? '✗' : '…'}</td>
            <td><strong>{r.name}</strong><div className="status">{r.detail}</div></td>
            <td style={{ color: 'var(--muted)' }}>{r.ms != null ? `${(r.ms / 1000).toFixed(1)}s` : ''}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}

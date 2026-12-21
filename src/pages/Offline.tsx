import { useEffect, useState } from 'react'
import { CheckCircle2, Download, Monitor, WifiOff } from 'lucide-react'
import { useSeo, REPO } from '../components/Layout'
import { formatBytes } from '../lib/files'
import { DESKTOP } from '../lib/platform'

type Item = { url: string; size: number }
const DONE_KEY = 'mx-offline-ready'
export const RELEASES = `${REPO}/releases/latest`

/** Save every tool on this device so it works with no data connection. */
export default function Offline() {
  useSeo('Use offline — Markmix PDF Suite', 'Save every Markmix PDF Suite tool on your device, or get the Windows app, and work with no internet connection.')
  const [list, setList] = useState<Item[] | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'done' | 'error'>(() => {
    try { return localStorage.getItem(DONE_KEY) ? 'done' : 'idle' } catch { return 'idle' }
  })
  const [got, setGot] = useState(0)

  useEffect(() => {
    if (DESKTOP) return
    fetch('/offline-files.json').then(r => r.json()).then(setList).catch(() => setList([]))
  }, [])
  const total = list?.reduce((a, f) => a + f.size, 0) ?? 0

  const save = async () => {
    if (!list?.length) return
    setState('saving'); setGot(0)
    try {
      const cache = await caches.open('mx-engines')
      let next = 0, bytes = 0
      // Three files at a time: quick without hogging the connection.
      await Promise.all([0, 1, 2].map(async () => {
        while (next < list.length) {
          const f = list[next++]
          if (!(await cache.match(f.url))) {
            const res = await fetch(f.url, { cache: 'reload' })
            if (!res.ok) throw new Error(f.url)
            await cache.put(f.url, res)
          }
          bytes += f.size
          setGot(bytes)
        }
      }))
      try { localStorage.setItem(DONE_KEY, new Date().toISOString()) } catch {}
      setState('done')
    } catch {
      setState('error')
    }
  }

  if (DESKTOP) {
    return (
      <div className="container prose">
        <h1><WifiOff size={26} style={{ verticalAlign: -4 }} /> Works offline</h1>
        <p>This is the desktop app: every tool, every OCR language and every AI model is already inside it. Nothing needs to be downloaded, and your files never leave this computer.</p>
      </div>
    )
  }

  return (
    <div className="container prose">
      <h1><WifiOff size={26} style={{ verticalAlign: -4 }} /> Use Markmix PDF Suite offline</h1>
      <p>Two ways to keep working with no data connection.</p>

      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}><Monitor size={20} style={{ verticalAlign: -3 }} /> Windows app</h2>
        <p style={{ margin: 0 }}>All 34 tools in one app, including the AI tools (Background Remover, Handwriting to Text, Image Enhancer) and every OCR language. Works fully offline from the first launch. Choose the installer, or the portable version that runs from a folder or USB stick without installing.</p>
        <div className="row"><a className="btn btn-primary" href={RELEASES} target="_blank" rel="noopener"><Download size={18} /> Download for Windows</a></div>
      </div>

      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}>On this phone or computer (in the browser)</h2>
        <p style={{ margin: 0 }}>Save all the tools on this device{list ? ` (about ${formatBytes(total)})` : ''}. Use Wi-Fi if you can. After that, open this site any time, even with data off. The AI tools save their models the first time you use each one.</p>
        {state === 'done' ? (
          <div className="note" style={{ margin: 0 }}><CheckCircle2 size={16} style={{ verticalAlign: -3, color: 'var(--ok)' }} /> All tools are saved on this device. <button className="btn btn-sm btn-outline" onClick={save}>Check for updates</button></div>
        ) : state === 'saving' ? (
          <>
            <div className="status">Saving… {formatBytes(got)} of {formatBytes(total)}</div>
            <div className="progress"><div style={{ width: `${Math.round((got / Math.max(1, total)) * 100)}%` }} /></div>
          </>
        ) : (
          <div className="row">
            <button className="btn btn-primary" disabled={!list?.length} onClick={save}><Download size={18} /> Save all tools for offline use</button>
            {state === 'error' && <span className="status">That didn't finish. Check your connection and try again; it continues where it stopped.</span>}
          </div>
        )}
        <p className="status" style={{ margin: 0 }}>Tip: add the site to your home screen (browser menu → “Install app” or “Add to Home screen”) so it opens like an app.</p>
      </div>
    </div>
  )
}

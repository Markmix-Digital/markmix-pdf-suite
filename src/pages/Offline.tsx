import { useEffect, useState } from 'react'
import { CheckCircle2, Download, Monitor, WifiOff } from 'lucide-react'
import { useSeo, REPO } from '../components/Layout'
import { formatBytes } from '../lib/files'
import { DESKTOP } from '../lib/platform'
import { APP_VERSION, checkForUpdate, RELEASES_PAGE as UPDATES_PAGE, type Update } from '../lib/updates'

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

  if (DESKTOP) return <AboutApp />

  return (
    <div className="container prose">
      <h1><WifiOff size={26} style={{ verticalAlign: -4 }} /> Use Markmix PDF Suite offline</h1>
      <p>Two ways to keep working with no data connection.</p>

      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}><Monitor size={20} style={{ verticalAlign: -3 }} /> Apps for Windows, Mac, Linux, Android and iPhone</h2>
        <p style={{ margin: 0 }}>All 35 tools in one app, fully offline from the first launch, with the high-quality engines built in: LibreOffice for perfect Word, Excel and PowerPoint to PDF (Windows, Mac and Android), Ghostscript for stronger PDF compression, a faster video engine, the most accurate English OCR and larger AI models. Windows also has a portable version that runs from a USB stick.</p>
        <div className="row"><a className="btn btn-primary" href={RELEASES} target="_blank" rel="noopener"><Download size={18} /> Download the app</a></div>
        <p className="status" style={{ margin: 0 }}>The apps tell you when a new version is out. On Android, the free app <a href="https://obtainium.imranr.dev" target="_blank" rel="noopener">Obtainium</a> can also install updates for you automatically.</p>
        <p className="status" style={{ margin: 0 }}>On the download page, pick the file for your device: <strong>Windows-Setup.exe</strong>, <strong>macOS-Apple-chip.dmg</strong> or <strong>macOS-Intel.dmg</strong>, <strong>Linux .AppImage</strong>, <strong>Android.apk</strong>, or <strong>iOS-unsigned.ipa</strong> (iPhone/iPad, install with the free <a href="https://sidestore.io" target="_blank" rel="noopener">SideStore</a> or <a href="https://altstore.io" target="_blank" rel="noopener">AltStore</a>). On iPhone you can also open this site in Safari → Share → <strong>Add to Home Screen</strong>.</p>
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

/** Apps: version, update check and offline notes. */
function AboutApp() {
  useSeo('About this app — Markmix PDF Suite', 'Version and updates.')
  const [state, setState] = useState<'idle' | 'checking' | 'latest' | 'offline' | 'found'>('idle')
  const [update, setUpdate] = useState<Update | null>(null)
  const check = async () => {
    setState('checking')
    if (!navigator.onLine) { setState('offline'); return }
    const u = await checkForUpdate(true)
    setUpdate(u); setState(u ? 'found' : 'latest')
  }
  return (
    <div className="container prose">
      <h1>Markmix PDF Suite <span className="status" style={{ fontSize: 18 }}>version {APP_VERSION}</span></h1>
      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}>Updates</h2>
        <p style={{ margin: 0 }}>When you're online, the app checks for a new version once a day and shows a bar at the top when one is ready. Your files and settings are kept when you update.</p>
        <div className="row">
          <button className="btn btn-primary" disabled={state === 'checking'} onClick={check}><Download size={18} /> {state === 'checking' ? 'Checking…' : 'Check for updates'}</button>
          {state === 'latest' && <span className="status"><CheckCircle2 size={16} style={{ verticalAlign: -3, color: 'var(--ok)' }} /> You have the newest version.</span>}
          {state === 'offline' && <span className="status">You're offline. Connect to the internet to check.</span>}
        </div>
        {state === 'found' && update && (
          <div className="note" style={{ margin: 0 }}>
            <strong>Version {update.version} is available.</strong> <a href={update.url} target="_blank" rel="noopener">Download it{update.size ? ` (${formatBytes(update.size)})` : ''}</a>, then open it to install over this one. <a href={update.page} target="_blank" rel="noopener">What's new</a>
          </div>
        )}
        <p className="status" style={{ margin: 0 }}>All versions: <a href={UPDATES_PAGE} target="_blank" rel="noopener">github.com/Markmix-Digital/markmix-pdf-suite/releases</a>. On Android you can also get updates automatically with the free app <a href="https://obtainium.imranr.dev" target="_blank" rel="noopener">Obtainium</a> (add this link to it).</p>
      </div>
      <div className="panel stack">
        <h2 style={{ marginTop: 0 }}><WifiOff size={20} style={{ verticalAlign: -3 }} /> Works offline</h2>
        <p style={{ margin: 0 }}>Every tool, engine (LibreOffice, Ghostscript, video), OCR language and AI model is inside this app. Nothing needs to be downloaded, and your files never leave this device.</p>
      </div>
    </div>
  )
}

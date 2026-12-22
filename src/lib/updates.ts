// "Check for updates" for the apps (Windows, macOS, Linux, Android). When online, it asks GitHub
// (free, no account or key) for the newest release at most once a day, and the app shows a small
// bar with a download link for this device. Offline, nothing happens. The website never needs it:
// it is always the newest version.
import { useEffect, useState } from 'react'
import { DESKTOP } from './platform'

export const APP_VERSION = __APP_VERSION__
const REPO = 'Markmix-Digital/markmix-pdf-suite'
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`
const LAST = 'mx-update-check'
const SKIP = 'mx-update-skip'

export type Update = { version: string; url: string; page: string; notes: string; size?: number }

/** 1.10.0 > 1.9.2 */
export function newer(a: string, b: string) {
  const pa = a.replace(/^v/, '').split('.').map(Number), pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) }
  return false
}

/** The right download for this device. */
function pickAsset(assets: { name: string; browser_download_url: string; size: number }[]) {
  const ua = navigator.userAgent
  const find = (re: RegExp) => assets.find(a => re.test(a.name))
  if (/Android/.test(ua)) return find(/Android\.apk$/i)
  if (/Windows/.test(ua)) {
    // The portable app keeps using the portable zip.
    return (window as any).__MX_PORTABLE__ ? find(/Portable\.zip$/i) : find(/Setup\.exe$/i)
  }
  if (/Mac OS X|Macintosh/.test(ua)) return undefined // Apple chip or Intel can't be told apart here: open the page
  if (/Linux/.test(ua)) return find(/\.AppImage$/i)
  return undefined
}

export async function checkForUpdate(force = false): Promise<Update | null> {
  if (!DESKTOP || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null
  try {
    if (!force) {
      const last = Number(localStorage.getItem(LAST) || 0)
      if (Date.now() - last < 20 * 3600_000) {
        const cached = localStorage.getItem(`${LAST}-result`)
        return cached ? (JSON.parse(cached) as Update | null) : null
      }
    }
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 8000)
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: ctrl.signal, headers: { Accept: 'application/vnd.github+json' } })
    clearTimeout(t)
    if (!res.ok) return null
    const r = await res.json()
    const version = String(r.tag_name || '').replace(/^v/, '')
    let found: Update | null = null
    if (version && newer(version, APP_VERSION)) {
      const asset = pickAsset(r.assets || [])
      found = { version, url: asset?.browser_download_url || r.html_url || RELEASES_PAGE, page: r.html_url || RELEASES_PAGE, notes: String(r.body || '').split('\n').find((l: string) => l.trim()) || '', size: asset?.size }
    }
    localStorage.setItem(LAST, String(Date.now()))
    localStorage.setItem(`${LAST}-result`, JSON.stringify(found))
    return found
  } catch {
    return null
  }
}

/** The update to show, unless the person chose "Later" for that version. */
export function useUpdate() {
  const [update, setUpdate] = useState<Update | null>(null)
  useEffect(() => {
    if (!DESKTOP) return
    const t = setTimeout(() => {
      checkForUpdate().then(u => {
        if (u && localStorage.getItem(SKIP) !== u.version) setUpdate(u)
      })
    }, 5000)
    return () => clearTimeout(t)
  }, [])
  const later = () => { if (update) localStorage.setItem(SKIP, update.version); setUpdate(null) }
  return { update, later }
}

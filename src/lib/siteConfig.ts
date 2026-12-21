// The landing page is controlled from the Markmix Digital dashboard (Dashboard → PDF Suite).
// Settings come from markmix-digital.vercel.app/api/pdf-suite, are remembered on the device and
// used straight away on the next visit. With no connection (or in the desktop app offline) the
// last saved settings are used, or the built-in ones below.
import { useSyncExternalStore } from 'react'
import meta from '../tools/meta.json'

export const CONFIG_URL = 'https://markmix-digital.vercel.app/api/pdf-suite'
const STORE = 'mx-suite-config'

export type ToolSetting = { slug: string; name?: string; short?: string; category?: string; show?: boolean; available?: boolean; badge?: string; note?: string }
export type CategorySetting = { id: string; name?: string; show?: boolean }
export type SuiteConfig = {
  hero: { title: string; accent: string; text: string; searchPlaceholder: string }
  announcement: { show: boolean; text: string; linkLabel: string; href: string; tone: 'info' | 'promo' | 'warning' }
  trust: string[]
  featuredTitle: string
  featuredBadge: string
  featured: { slug: string }[]
  allToolsTitle: string
  categories: CategorySetting[]
  tools: ToolSetting[]
  support: { show: boolean; title: string; text: string; button: string; href: string; onResults: boolean; inHeader: boolean }
  seo: { title: string; description: string }
}

export const DEFAULT_CONFIG: SuiteConfig = {
  hero: {
    title: 'Every PDF tool you need.',
    accent: 'Free.',
    text: '{count} tools to merge, compress, convert, edit, sign and scan PDFs — plus image tools and a word processor. Everything runs in your browser.',
    searchPlaceholder: 'What do you want to do? e.g. compress, sign, passport…'
  },
  announcement: { show: false, text: '', linkLabel: '', href: '', tone: 'info' },
  trust: ['100% free', 'No sign-up', 'Your files never leave your device', 'Open source'],
  featuredTitle: 'Featured',
  featuredBadge: 'MARKMIX ORIGINAL',
  featured: meta.featured.map(slug => ({ slug })),
  allToolsTitle: 'All tools',
  categories: meta.categories.map(c => ({ id: c.id, name: c.name, show: true })),
  tools: meta.tools.map(t => ({ slug: t.slug, name: t.name, short: t.short, category: t.category, show: true, available: true, badge: '', note: '' })),
  support: {
    show: true,
    title: 'Keep these tools free',
    text: 'No ads, no sign-up, no limits. If Markmix PDF Suite saved you time, a small donation helps pay for hosting and new tools.',
    button: 'Donate',
    href: 'https://markmix-digital.vercel.app/donate?project=markmix-pdf-suite',
    onResults: true,
    inHeader: true
  },
  seo: {
    title: 'Markmix PDF Suite — Free PDF, image & document tools',
    description: '{count} free tools to merge, compress, convert, edit, sign and scan PDFs, enhance images and write documents. Your files never leave your device.'
  }
}

const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** Merge saved settings over the defaults, ignoring anything unknown or malformed. */
export function normalize(raw: unknown): SuiteConfig {
  const r = obj(raw), d = DEFAULT_CONFIG
  const hero = obj(r.hero), ann = obj(r.announcement), sup = obj(r.support), seo = obj(r.seo)
  const known = new Set(meta.tools.map(t => t.slug))
  const knownCat = new Set(meta.categories.map(c => c.id))

  // Tools: the saved order first, then any tools added to the suite since the settings were saved.
  const savedTools = arr(r.tools).map(obj).filter(t => typeof t.slug === 'string' && known.has(t.slug as string))
  const seen = new Set<string>()
  const tools: ToolSetting[] = []
  for (const t of savedTools) {
    const slug = t.slug as string
    if (seen.has(slug)) continue
    seen.add(slug)
    const def = d.tools.find(x => x.slug === slug)!
    tools.push({
      slug,
      name: str(t.name, '').trim() || def.name,
      short: str(t.short, '').trim() || def.short,
      category: knownCat.has(t.category as string) ? (t.category as string) : def.category,
      show: bool(t.show, true),
      available: bool(t.available, true),
      badge: str(t.badge, '').trim(),
      note: str(t.note, '').trim()
    })
  }
  for (const t of d.tools) if (!seen.has(t.slug)) tools.push(t)

  const savedCats = arr(r.categories).map(obj).filter(c => knownCat.has(c.id as string))
  const catSeen = new Set<string>()
  const categories: CategorySetting[] = []
  for (const c of savedCats) {
    const id = c.id as string
    if (catSeen.has(id)) continue
    catSeen.add(id)
    categories.push({ id, name: str(c.name, '').trim() || d.categories.find(x => x.id === id)!.name, show: bool(c.show, true) })
  }
  for (const c of d.categories) if (!catSeen.has(c.id)) categories.push(c)

  const featured = 'featured' in r
    ? arr(r.featured).map(obj).map(f => ({ slug: str(f.slug, '') })).filter(f => known.has(f.slug))
    : d.featured
  const trust = 'trust' in r ? arr(r.trust).filter((s): s is string => typeof s === 'string' && !!s.trim()) : d.trust
  const tone = ann.tone === 'promo' || ann.tone === 'warning' ? ann.tone : 'info'

  return {
    hero: {
      title: str(hero.title, '').trim() || d.hero.title,
      accent: str(hero.accent, d.hero.accent),
      text: str(hero.text, '').trim() || d.hero.text,
      searchPlaceholder: str(hero.searchPlaceholder, '').trim() || d.hero.searchPlaceholder
    },
    announcement: { show: bool(ann.show, false) && !!str(ann.text, '').trim(), text: str(ann.text, ''), linkLabel: str(ann.linkLabel, ''), href: safeHref(str(ann.href, '')), tone },
    trust,
    featuredTitle: str(r.featuredTitle, '').trim() || d.featuredTitle,
    featuredBadge: str(r.featuredBadge, d.featuredBadge),
    featured,
    allToolsTitle: str(r.allToolsTitle, '').trim() || d.allToolsTitle,
    categories,
    tools,
    support: {
      show: bool(sup.show, d.support.show),
      title: str(sup.title, '').trim() || d.support.title,
      text: str(sup.text, '').trim() || d.support.text,
      button: str(sup.button, '').trim() || d.support.button,
      href: safeHref(str(sup.href, '')) || d.support.href,
      onResults: bool(sup.onResults, d.support.onResults),
      inHeader: bool(sup.inHeader, d.support.inHeader)
    },
    seo: { title: str(seo.title, '').trim() || d.seo.title, description: str(seo.description, '').trim() || d.seo.description }
  }
}

/** Only https links and links within the suite. */
function safeHref(h: string) {
  const v = h.trim()
  return /^https:\/\//i.test(v) || /^\/(?!\/)/.test(v) ? v : ''
}

let current: SuiteConfig = (() => {
  try { const s = localStorage.getItem(STORE); if (s) return normalize(JSON.parse(s)) } catch {}
  return DEFAULT_CONFIG
})()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn) }

/** Fetch the latest settings in the background (never blocks the page). */
export async function refreshConfig() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000)
    const res = await fetch(CONFIG_URL, { signal: ctrl.signal, cache: 'no-cache' })
    clearTimeout(timer)
    if (!res.ok) return
    const raw = await res.json()
    const next = normalize(raw)
    try { localStorage.setItem(STORE, JSON.stringify(raw)) } catch {}
    if (JSON.stringify(next) !== JSON.stringify(current)) { current = next; listeners.forEach(f => f()) }
  } catch { /* offline or blocked: keep what we have */ }
}

export function useConfig(): SuiteConfig {
  return useSyncExternalStore(subscribe, () => current, () => current)
}
export const getConfig = () => current

/** Fill in "{count}" with the number of tools shown (and talk about "your computer" in the desktop app). */
export const fill = (s: string, count: number) => {
  const out = s.replace(/\{count\}/g, String(count))
  return import.meta.env.VITE_DESKTOP === '1' ? out.replace(/\bin your browser\b/gi, 'on your computer') : out
}

import { lazy, useMemo, type ComponentType, type LazyExoticComponent } from 'react'
import { BookOpen, ClipboardList, Combine, FileArchive, Contact, Contrast, Crop, Eraser, EyeOff, FileText, FileType, GitCompare, Hash, Image, ImagePlus, LayoutGrid, ListOrdered, Lock, LockOpen, Minimize2, NotebookPen, PenLine, Presentation, RefreshCw, RotateCw, ScanLine, ScanText, Scissors, Sheet, Signature, Sparkles, Stamp, Table, Type, Wrench } from 'lucide-react'
import meta from './meta.json'
import { useConfig, type SuiteConfig } from '../lib/siteConfig'

export type Category = { id: string; name: string }
export type ToolMeta = { slug: string; name: string; category: string; icon: string; short: string; seo: string; show?: boolean; available?: boolean; badge?: string; note?: string }

export const categories: Category[] = meta.categories
export const tools: ToolMeta[] = meta.tools
export const featured: ToolMeta[] = meta.featured.map(s => tools.find(t => t.slug === s)!)

export function toolBySlug(slug: string) {
  return tools.find(t => t.slug === slug)
}

const iconMap: Record<string, ComponentType<{ size?: number }>> = { BookOpen, ClipboardList, Combine, FileArchive, Contact, Contrast, Crop, Eraser, EyeOff, FileText, FileType, GitCompare, Hash, Image, ImagePlus, LayoutGrid, ListOrdered, Lock, LockOpen, Minimize2, NotebookPen, PenLine, Presentation, RefreshCw, RotateCw, ScanLine, ScanText, Scissors, Sheet, Signature, Sparkles, Stamp, Table, Type, Wrench }

export function ToolIcon({ name, size = 22 }: { name: string; size?: number }) {
  const I = (iconMap[name] ?? FileText) as ComponentType<{ size?: number }>
  return <I size={size} />
}

// Each tool's code is only downloaded when someone opens that tool.
const modules = import.meta.glob('./impl/*.tsx')
const cache: Record<string, LazyExoticComponent<ComponentType>> = {}

export function toolComponent(slug: string) {
  const key = `./impl/${slug}.tsx`
  if (!modules[key]) return null
  cache[slug] ??= lazy(modules[key] as () => Promise<{ default: ComponentType }>)
  return cache[slug]
}

const started = new Set<string>()
/** Start downloading a tool's code early (on hover/touch), so it opens instantly when clicked. */
export function preloadTool(slug: string) {
  const key = `./impl/${slug}.tsx`
  if (started.has(slug) || !modules[key]) return
  started.add(slug)
  modules[key]().catch(() => started.delete(slug))
}

/** Props that make a link start loading its tool as soon as the visitor reaches for it. */
export const preloadProps = (slug: string) => ({
  onPointerEnter: () => preloadTool(slug),
  onTouchStart: () => preloadTool(slug),
  onFocus: () => preloadTool(slug)
})

/** Is this a good moment to download things in the background? (Not on data-saver or slow networks.) */
export function goodConnection() {
  const c = (navigator as any).connection
  if (!c) return true
  if (c.saveData) return false
  return !/(^|-)2g$/.test(c.effectiveType || '') && c.effectiveType !== '3g'
}

/** When the page is idle, quietly fetch the most-used tools so they open instantly. */
export function preloadPopular(slugs: string[]) {
  if (!goodConnection()) return
  const run = () => slugs.forEach((s, i) => setTimeout(() => preloadTool(s), i * 400))
  const ric = (window as any).requestIdleCallback
  ric ? ric(run, { timeout: 4000 }) : setTimeout(run, 2500)
}

/** Tools that can take a given result file next (for "Continue with another tool"). */
export function nextToolsFor(type: string): ToolMeta[] {
  const pdfNext = ['compress-pdf', 'merge-pdf', 'sign-pdf', 'protect-pdf', 'page-numbers', 'watermark-pdf', 'organize-pdf', 'pdf-to-jpg']
  const imgNext = ['jpg-to-pdf', 'image-enhancer', 'background-remover', 'image-converter', 'passport-id-photo']
  const list = type === 'application/pdf' ? pdfNext : type.startsWith('image/') ? imgNext : []
  return list.map(s => toolBySlug(s)!).filter(Boolean)
}

/** Tools and categories as set in the dashboard (names, order, hidden, badges). */
export function applyConfig(c: SuiteConfig) {
  const all: ToolMeta[] = c.tools.map(ts => {
    const base = tools.find(t => t.slug === ts.slug)!
    return { ...base, name: ts.name || base.name, short: ts.short || base.short, category: ts.category || base.category, show: ts.show !== false, available: ts.available !== false, badge: ts.badge || '', note: ts.note || '' }
  })
  const listed = all.filter(t => t.show)
  const cats = c.categories.filter(x => x.show !== false).map(x => ({ id: x.id, name: x.name || categories.find(k => k.id === x.id)!.name }))
    .filter(x => listed.some(t => t.category === x.id))
  const allCats = c.categories.map(x => ({ id: x.id, name: x.name || categories.find(k => k.id === x.id)!.name }))
  const feat = c.featured.map(f => listed.find(t => t.slug === f.slug)).filter((t): t is ToolMeta => !!t)
  const listedSlugs = new Set(listed.filter(t => cats.some(x => x.id === t.category)).map(t => t.slug))
  return { all, listed: listed.filter(t => listedSlugs.has(t.slug)), categories: cats, allCategories: allCats, featured: feat, info: (slug: string) => all.find(t => t.slug === slug) }
}

export function useSuite() {
  const c = useConfig()
  return useMemo(() => ({ config: c, ...applyConfig(c) }), [c])
}

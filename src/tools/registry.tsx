import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { BookOpen, ClipboardList, Combine, Contact, Contrast, Crop, Eraser, EyeOff, FileText, FileType, GitCompare, Hash, Image, ImagePlus, LayoutGrid, ListOrdered, Lock, LockOpen, Minimize2, NotebookPen, PenLine, Presentation, RefreshCw, RotateCw, ScanLine, ScanText, Scissors, Sheet, Signature, Sparkles, Stamp, Table, Type, Wrench } from 'lucide-react'
import meta from './meta.json'

export type Category = { id: string; name: string }
export type ToolMeta = { slug: string; name: string; category: string; icon: string; short: string; seo: string }

export const categories: Category[] = meta.categories
export const tools: ToolMeta[] = meta.tools
export const featured: ToolMeta[] = meta.featured.map(s => tools.find(t => t.slug === s)!)

export function toolBySlug(slug: string) {
  return tools.find(t => t.slug === slug)
}

const iconMap: Record<string, ComponentType<{ size?: number }>> = { BookOpen, ClipboardList, Combine, Contact, Contrast, Crop, Eraser, EyeOff, FileText, FileType, GitCompare, Hash, Image, ImagePlus, LayoutGrid, ListOrdered, Lock, LockOpen, Minimize2, NotebookPen, PenLine, Presentation, RefreshCw, RotateCw, ScanLine, ScanText, Scissors, Sheet, Signature, Sparkles, Stamp, Table, Type, Wrench }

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

/** Tools that can take a given result file next (for "Continue with another tool"). */
export function nextToolsFor(type: string): ToolMeta[] {
  const pdfNext = ['compress-pdf', 'merge-pdf', 'sign-pdf', 'protect-pdf', 'page-numbers', 'watermark-pdf', 'organize-pdf', 'pdf-to-jpg']
  const imgNext = ['jpg-to-pdf', 'image-enhancer', 'background-remover', 'image-converter', 'passport-id-photo']
  const list = type === 'application/pdf' ? pdfNext : type.startsWith('image/') ? imgNext : []
  return list.map(s => toolBySlug(s)!).filter(Boolean)
}

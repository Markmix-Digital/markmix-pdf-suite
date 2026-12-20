import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, Check } from 'lucide-react'
import { categories, featured, tools, ToolIcon, type ToolMeta } from '../tools/registry'
import { useSeo } from '../components/Layout'
import { t } from '../i18n'

// Extra words people type, so search finds the right tool.
const synonyms: Record<string, string> = {
  'merge-pdf': 'combine join', 'split-pdf': 'extract remove delete pages separate', 'organize-pdf': 'reorder sort arrange delete insert pages',
  'compress-pdf': 'reduce shrink smaller size whatsapp email', 'repair-pdf': 'fix broken corrupt damaged', 'grayscale-pdf': 'black white ink',
  'booklet-print-layout': 'print n-up 2 4 8 per sheet pamphlet programme', 'jpg-to-pdf': 'image photo png picture camera',
  'word-to-pdf': 'docx doc', 'excel-to-pdf': 'xlsx spreadsheet', 'powerpoint-to-pdf': 'pptx slides ppt', 'pdf-to-jpg': 'image png picture',
  'pdf-to-word': 'docx doc editable', 'pdf-to-excel': 'xlsx table spreadsheet', 'pdf-to-markdown': 'md text',
  'edit-pdf': 'write add text annotate draw', 'watermark-pdf': 'stamp logo', 'pdf-forms': 'fill form fields',
  'unlock-pdf': 'remove password decrypt', 'protect-pdf': 'password encrypt secure', 'sign-pdf': 'signature esign',
  'redact-pdf': 'hide black out censor', 'document-scanner': 'scan camera photo', 'ocr-pdf': 'text recognize searchable scan',
  'handwriting-to-text': 'handwritten notes transcribe', 'image-enhancer': 'quality sharpen blur upscale improve clear',
  'background-remover': 'remove bg transparent cutout', 'passport-id-photo': 'passport visa ghana card id photo picture',
  'image-converter': 'heic webp png jpg resize compress convert', 'markmix-writer': 'word processor write type document editor'
}

function ToolCard({ tool }: { tool: ToolMeta }) {
  return (
    <Link to={`/${tool.slug}`} className="tool-card" style={{ ['--tc' as any]: `var(--c-${tool.category})` }}>
      <div className="tool-ic"><ToolIcon name={tool.icon} /></div>
      <div><h3>{tool.name}</h3><p>{tool.short}</p></div>
    </Link>
  )
}

export default function Home() {
  useSeo('Markmix PDF Suite — Free PDF, image & document tools', `${tools.length} free tools to merge, compress, convert, edit, sign and scan PDFs, enhance images and write documents. Your files never leave your device.`)
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const cat = params.get('c') ?? 'all'

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return null
    return tools.filter(tl => {
      const hay = `${tl.name} ${tl.short} ${synonyms[tl.slug] ?? ''}`.toLowerCase()
      return words.every(w => hay.includes(w))
    })
  }, [q])

  const shown = categories.filter(c => cat === 'all' || c.id === cat)

  return (
    <div className="container">
      <section className="hero">
        <h1>Every PDF tool you need. <em>Free.</em></h1>
        <p>{tools.length} tools to merge, compress, convert, edit, sign and scan PDFs — plus image tools and a word processor. Everything runs in your browser.</p>
        <div className="search">
          <Search size={20} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('search.placeholder')} aria-label="Search tools" />
        </div>
        <div className="trust">
          <span><Check size={16} /> {t('trust.free')}</span>
          <span><Check size={16} /> {t('trust.nosignup')}</span>
          <span><Check size={16} /> {t('trust.private')}</span>
          <span><Check size={16} /> {t('trust.open')}</span>
        </div>
      </section>

      {results ? (
        <section>
          <div className="section-title">{results.length} result{results.length === 1 ? '' : 's'}</div>
          {results.length ? <div className="tools">{results.map(tl => <ToolCard key={tl.slug} tool={tl} />)}</div>
            : <p className="empty">No tool matches “{q}”. Try another word, like “compress” or “photo”.</p>}
        </section>
      ) : (
        <>
          <div className="section-title">Featured</div>
          <div className="featured">
            {featured.map(f => (
              <Link key={f.slug} to={`/${f.slug}`} className="feat-card">
                <ToolIcon name={f.icon} size={30} />
                <span className="badge">MARKMIX ORIGINAL</span>
                <h3>{f.name}</h3>
                <p>{f.short}</p>
              </Link>
            ))}
          </div>

          <div className="section-title" style={{ marginTop: 36 }}>All tools</div>
          <div className="tabs" role="tablist">
            <button className={`tab ${cat === 'all' ? 'on' : ''}`} onClick={() => setParams({})}>All</button>
            {categories.map(c => (
              <button key={c.id} className={`tab ${cat === c.id ? 'on' : ''}`} onClick={() => setParams({ c: c.id })}>{c.name}</button>
            ))}
          </div>
          {shown.map(c => (
            <section key={c.id} className="cat-block">
              <h2><span className="cat-dot" style={{ background: `var(--c-${c.id})` }} />{c.name}</h2>
              <div className="tools">{tools.filter(tl => tl.category === c.id).map(tl => <ToolCard key={tl.slug} tool={tl} />)}</div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

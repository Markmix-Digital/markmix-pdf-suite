import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, Check } from 'lucide-react'
import { SupportCard } from '../components/SupportCard'
import { ToolIcon, preloadProps, preloadPopular, useSuite, type ToolMeta } from '../tools/registry'
import { fill } from '../lib/siteConfig'
import { useSeo } from '../components/Layout'

// Extra words people type, so search finds the right tool.
const synonyms: Record<string, string> = {
  'merge-pdf': 'combine join', 'split-pdf': 'extract remove delete pages separate', 'organize-pdf': 'reorder sort arrange delete insert pages',
  'compress-pdf': 'reduce shrink smaller size whatsapp email', 'compress-files': 'reduce shrink smaller size photo image video mp4 audio mp3 music word excel powerpoint zip any file whatsapp email', 'repair-pdf': 'fix broken corrupt damaged', 'grayscale-pdf': 'black white ink',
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
    <Link to={`/${tool.slug}`} className="tool-card" style={{ ['--tc' as any]: `var(--c-${tool.category})` }} {...preloadProps(tool.slug)}>
      <div className="tool-ic"><ToolIcon name={tool.icon} /></div>
      <div><h3>{tool.name}{tool.badge && <span className="tool-badge">{tool.badge}</span>}</h3><p>{tool.short}</p></div>
    </Link>
  )
}

export default function Home() {
  const { config, listed, categories, featured } = useSuite()
  useSeo(fill(config.seo.title, listed.length), fill(config.seo.description, listed.length))
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const cat = params.get('c') ?? 'all'

  // Quietly get the most-used tools ready once the page has settled.
  useEffect(() => { preloadPopular([...featured.slice(0, 2).map(f => f.slug), 'compress-pdf', 'merge-pdf']) }, [featured])

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return null
    return listed.filter(tl => {
      const hay = `${tl.name} ${tl.short} ${synonyms[tl.slug] ?? ''}`.toLowerCase()
      return words.every(w => hay.includes(w))
    })
  }, [q, listed])

  const shown = categories.filter(c => cat === 'all' || c.id === cat)

  return (
    <div className="container">
      <section className="hero">
        <h1>{config.hero.title}{config.hero.accent && <> <em>{config.hero.accent}</em></>}</h1>
        <p>{fill(config.hero.text, listed.length)}</p>
        <div className="search">
          <Search size={20} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={config.hero.searchPlaceholder} aria-label="Search tools" />
        </div>
        {config.trust.length > 0 && (
          <div className="trust">
            {config.trust.map(x => <span key={x}><Check size={16} /> {x}</span>)}
          </div>
        )}
      </section>

      {results ? (
        <section>
          <div className="section-title">{results.length} result{results.length === 1 ? '' : 's'}</div>
          {results.length ? <div className="tools">{results.map(tl => <ToolCard key={tl.slug} tool={tl} />)}</div>
            : <p className="empty">No tool matches “{q}”. Try another word, like “compress” or “photo”.</p>}
        </section>
      ) : (
        <>
          {featured.length > 0 && <>
            <div className="section-title">{config.featuredTitle}</div>
            <div className="featured">
              {featured.map(f => (
                <Link key={f.slug} to={`/${f.slug}`} className="feat-card" {...preloadProps(f.slug)}>
                  <ToolIcon name={f.icon} size={30} />
                  {(f.badge || config.featuredBadge) && <span className="badge">{f.badge || config.featuredBadge}</span>}
                  <h3>{f.name}</h3>
                  <p>{f.short}</p>
                </Link>
              ))}
            </div>
          </>}

          <div className="section-title" style={{ marginTop: 36 }}>{config.allToolsTitle}</div>
          <div className="tabs" role="tablist">
            <button className={`tab ${cat === 'all' ? 'on' : ''}`} onClick={() => setParams({})}>All</button>
            {categories.map(c => (
              <button key={c.id} className={`tab ${cat === c.id ? 'on' : ''}`} onClick={() => setParams({ c: c.id })}>{c.name}</button>
            ))}
          </div>
          {shown.map(c => (
            <section key={c.id} className="cat-block">
              <h2><span className="cat-dot" style={{ background: `var(--c-${c.id})` }} />{c.name}</h2>
              <div className="tools">{listed.filter(tl => tl.category === c.id).map(tl => <ToolCard key={tl.slug} tool={tl} />)}</div>
            </section>
          ))}
          <div style={{ margin: '36px 0 8px' }}><SupportCard /></div>
        </>
      )}
    </div>
  )
}

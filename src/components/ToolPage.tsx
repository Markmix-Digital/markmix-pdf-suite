import { Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader2, ShieldCheck } from 'lucide-react'
import { categories, toolBySlug, toolComponent, ToolIcon, tools } from '../tools/registry'
import { useSeo } from './Layout'
import NotFound from '../pages/NotFound'

export default function ToolPage() {
  const { slug = '' } = useParams()
  const tool = toolBySlug(slug)
  useSeo(tool ? `${tool.name} — Free & private | Markmix PDF Suite` : 'Not found', tool?.seo ?? '')
  if (!tool) return <NotFound />
  const Comp = toolComponent(slug)
  const related = tools.filter(t => t.category === tool.category && t.slug !== tool.slug)
  const cat = categories.find(c => c.id === tool.category)!

  return (
    <div className="container">
      <div className="tool-head" style={{ ['--tc' as any]: `var(--c-${tool.category})` }}>
        <div className="tool-ic"><ToolIcon name={tool.icon} size={28} /></div>
        <h1>{tool.name}</h1>
        <p>{tool.short}</p>
        <p className="status" style={{ marginTop: 8 }}><ShieldCheck size={14} style={{ verticalAlign: -2, color: 'var(--ok)' }} /> Free · No sign-up · Your files stay on your device</p>
      </div>
      <div className="tool-body">
        {Comp ? (
          <Suspense fallback={<div className="panel status" style={{ textAlign: 'center' }}><Loader2 className="spin" size={20} style={{ verticalAlign: -4 }} /> Loading tool…</div>}>
            <Comp />
          </Suspense>
        ) : (
          <div className="panel note">This tool is coming very soon.</div>
        )}
      </div>
      {related.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div className="section-title">More in {cat.name}</div>
          <div className="tools">
            {related.map(t => (
              <Link key={t.slug} to={`/${t.slug}`} className="tool-card" style={{ ['--tc' as any]: `var(--c-${t.category})` }}>
                <div className="tool-ic"><ToolIcon name={t.icon} /></div>
                <div><h3>{t.name}</h3><p>{t.short}</p></div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

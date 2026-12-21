import { Heart } from 'lucide-react'
import { useSuite } from '../tools/registry'

/** The donate card. Its words, link and where it shows are set in the Markmix dashboard. */
export function SupportCard({ compact = false }: { compact?: boolean }) {
  const { config } = useSuite()
  const s = config.support
  if (!s.show) return null
  return (
    <div className={`support-card${compact ? ' compact' : ''}`}>
      <Heart size={compact ? 20 : 26} className="support-heart" />
      <div className="support-text"><strong>{s.title}</strong><span>{s.text}</span></div>
      <a className="btn btn-primary" href={s.href} target={s.href.startsWith('/') ? undefined : '_blank'} rel="noopener">{s.button}</a>
    </div>
  )
}


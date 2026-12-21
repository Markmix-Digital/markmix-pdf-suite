import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Heart, GitBranch as Github, Briefcase, Send, Coffee, Smartphone } from 'lucide-react'
import { getConfig } from '../lib/siteConfig'
import { useSeo, MARKMIX, REPO, SITE } from '../components/Layout'
import { DESKTOP } from '../lib/platform'
import changelog from '../changelog.json'

// Donations go through the Markmix Digital website's Donate page (mobile money and card in Paystack's
// popup, managed in the Markmix dashboard). The other buttons stay hidden until a link is set.
export const SUPPORT_LINKS = {
  paystack: `${MARKMIX}/donate?project=markmix-pdf-suite`,
  buyMeACoffee: '', // e.g. https://buymeacoffee.com/markmix
  githubSponsors: '' // e.g. https://github.com/sponsors/onebismark
}

export function Support() {
  const donate = getConfig().support.href || SUPPORT_LINKS.paystack
  useSeo('Support Markmix — Markmix PDF Suite', 'Markmix PDF Suite is free and open source. Here is how you can help keep it that way.')
  const has = Object.values(SUPPORT_LINKS).some(Boolean)
  return (
    <div className="container prose">
      <h1><Heart size={28} color="var(--accent)" style={{ verticalAlign: -4 }} /> Support Markmix</h1>
      <p>Markmix PDF Suite is completely free — no ads, no limits, no sign-up — and it will stay that way. If it saved you time or money, here's how you can help.</p>

      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Donate</h2>
        {has ? (
          <div className="row">
            {donate && <a className="btn btn-primary" href={donate} target="_blank" rel="noopener"><Smartphone size={18} /> Donate with mobile money or card</a>}
            {SUPPORT_LINKS.buyMeACoffee && <a className="btn btn-outline" href={SUPPORT_LINKS.buyMeACoffee} target="_blank" rel="noopener"><Coffee size={18} /> Buy me a coffee</a>}
            {SUPPORT_LINKS.githubSponsors && <a className="btn btn-outline" href={SUPPORT_LINKS.githubSponsors} target="_blank" rel="noopener"><Github size={18} /> GitHub Sponsors</a>}
          </div>
        ) : <p>Donation links are coming soon. Until then, sharing the site helps the most.</p>}
      </div>

      <div className="panel">
        <h2 style={{ marginTop: 0 }}><Briefcase size={20} style={{ verticalAlign: -3 }} /> Hire Markmix Digital</h2>
        <p>The best way to support this project: let us build your website, app or business system. We also set up branded, offline versions of this suite for print shops, schools and offices.</p>
        <a className="btn btn-primary" href={MARKMIX} target="_blank" rel="noopener">Visit Markmix Digital</a>
      </div>

      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Other ways to help</h2>
        <ul>
          <li>Share Markmix PDF Suite with friends, classmates and colleagues.</li>
          <li>Star the project on <a href={REPO} target="_blank" rel="noopener">GitHub</a>, or contribute code.</li>
          <li><Link to="/feedback">Report bugs and suggest tools</Link>.</li>
        </ul>
      </div>
    </div>
  )
}

export function Privacy() {
  useSeo('Privacy — Markmix PDF Suite', 'Your files never leave your device. Here is exactly how Markmix PDF Suite handles your data.')
  return (
    <div className="container prose">
      <h1>Privacy</h1>
      <p><strong>Short version: your files never leave your device.</strong></p>
      <h2>Your files</h2>
      <p>Every tool runs inside your browser using WebAssembly and JavaScript. When you add a file, it is read and processed on your phone or computer. It is never uploaded to us or anyone else, and we cannot see it.</p>
      <h2>Downloads the tools need</h2>
      <p>Some tools (OCR, Handwriting to Text, Image Enhancer, Background Remover, high-quality office conversion) need an engine or AI model the first time you use them. These are downloaded to your browser and cached, and the tool tells you the size first. Downloading them does not send your files anywhere.</p>
      <h2>Analytics</h2>
      <p>We use Vercel Web Analytics to count page visits. It does not use cookies, does not track you across sites and never sees your files.</p>
      <h2>Feedback form</h2>
      <p>If you send feedback, we receive the message and the email address you choose to give (optional), only to reply to you.</p>
      <h2>Open source</h2>
      <p>You don't have to trust us: the full source code is public on <a href={REPO} target="_blank" rel="noopener">GitHub</a>.</p>
    </div>
  )
}

export function Changelog() {
  useSeo("What's new — Markmix PDF Suite", 'New tools and improvements in Markmix PDF Suite.')
  return (
    <div className="container prose">
      <h1>What's new</h1>
      {changelog.map(e => (
        <div className="panel" key={e.version}>
          <h2 style={{ marginTop: 0 }}>v{e.version} <span className="status">· {e.date}</span></h2>
          <ul>{e.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      ))}
    </div>
  )
}

export function Feedback() {
  useSeo('Feedback & bug reports — Markmix PDF Suite', 'Tell us what to improve, report a bug or suggest a new tool.')
  const [kind, setKind] = useState('Suggestion')
  const [msg, setMsg] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const send = async () => {
    setState('sending')
    try {
      const r = await fetch(DESKTOP ? `${SITE}/api/feedback` : '/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, message: msg, email, page: document.referrer }) })
      setState(r.ok ? 'sent' : 'error')
    } catch { setState('error') }  // offline: the message stays in the box so it can be sent later
  }
  return (
    <div className="container prose">
      <h1>Feedback & bugs</h1>
      <p>Found a bug? Want a new tool? Tell us — every message is read.</p>
      {state === 'sent' ? <div className="panel result"><h3><Send size={20} /> Thank you! Your message was sent.</h3></div> : (
        <div className="panel stack">
          <div className="seg">{['Suggestion', 'Bug', 'New tool idea', 'Other'].map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k}</button>)}</div>
          <label className="field">Message<textarea className="input" rows={6} value={msg} onChange={e => setMsg(e.target.value)} maxLength={5000} placeholder={kind === 'Bug' ? 'Which tool, what you did, and what went wrong…' : 'Your idea…'} /></label>
          <label className="field">Email <span className="hint">Optional — only if you want a reply</span><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          {state === 'error' && <div className="note err">Couldn't send right now. Please try again later.</div>}
          <div><button className="btn btn-primary" disabled={msg.trim().length < 3 || state === 'sending'} onClick={send}><Send size={18} /> {state === 'sending' ? 'Sending…' : 'Send'}</button></div>
        </div>
      )}
    </div>
  )
}

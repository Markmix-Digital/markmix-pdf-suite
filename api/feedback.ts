// Vercel serverless function: sends feedback to Markmix by email through Resend.
// Set these in Vercel → Project → Settings → Environment Variables:
//   RESEND_API_KEY   your Resend API key
//   FEEDBACK_TO      the inbox that receives feedback
//   FEEDBACK_FROM    a sender on your verified Resend domain (optional; defaults to Resend's test sender)

export const config = { runtime: 'edge' }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

// The desktop app sends feedback from its own origin.
const APP_ORIGINS = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost']

export default async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get('origin') || ''
  const cors: Record<string, string> = APP_ORIGINS.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
    : {}
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const res = await handle(req)
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
  return res
}

async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const key = process.env.RESEND_API_KEY
  const to = process.env.FEEDBACK_TO
  if (!key || !to) return new Response('Feedback is not configured', { status: 503 })

  let body: any
  try { body = await req.json() } catch { return new Response('Bad request', { status: 400 }) }
  const message = String(body?.message ?? '').slice(0, 5000).trim()
  const kind = String(body?.kind ?? 'Feedback').slice(0, 40)
  const email = String(body?.email ?? '').slice(0, 200).trim()
  if (message.length < 3) return new Response('Message too short', { status: 400 })
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.FEEDBACK_FROM || 'Markmix PDF Suite <onboarding@resend.dev>',
      to: [to],
      subject: `[Markmix PDF Suite] ${kind}`,
      reply_to: validEmail ? email : undefined,
      html: `<p><strong>${esc(kind)}</strong></p><p style="white-space:pre-wrap">${esc(message)}</p><p>From: ${validEmail ? esc(email) : 'anonymous'}</p>`
    })
  })
  return new Response(r.ok ? 'ok' : 'failed', { status: r.ok ? 200 : 502 })
}

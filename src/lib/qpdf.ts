import { useEffect } from 'react'
/** Run qpdf (compiled to WebAssembly) on in-memory files, in a background worker. */
let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()

function get() {
  if (!worker) {
    worker = new Worker(new URL('../workers/qpdf.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; out?: Uint8Array; error?: string }>) => {
      const w = waiting.get(e.data.id)
      if (!w) return
      waiting.delete(e.data.id)
      e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.out)
    }
    worker.onerror = () => {
      for (const w of waiting.values()) w.reject(new Error('The PDF engine stopped. Please try again.'))
      waiting.clear(); worker?.terminate(); worker = null
    }
  }
  return worker
}

function send(msg: object, transfer: Transferable[] = []): Promise<any> {
  const id = ++seq
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); get().postMessage({ id, ...msg }, transfer) })
}

/** Load and compile the engine ahead of time (call when a tool that needs it opens). */
export const warmQpdf = () => { send({ warm: true }).catch(() => {}) }

export async function runQpdf(args: string[], inputs: Record<string, Uint8Array>, outputPath = '/out.pdf'): Promise<Uint8Array> {
  // Copy inputs so callers can keep using their bytes.
  const copies: Record<string, Uint8Array> = {}
  for (const [k, v] of Object.entries(inputs)) copies[k] = v.slice()
  return send({ args, inputs: copies, outputPath }, Object.values(copies).map(c => c.buffer))
}

/** Tools that use qpdf call this so the engine is ready by the time the visitor clicks. */
export function useWarmQpdf() { useEffect(warmQpdf, []) }

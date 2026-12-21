// Talks to the image compression workers (src/workers/codec.worker.ts).
// Two workers share the work, so several photos are compressed at the same time.
import type { ShrinkIn, ShrinkOpts, ShrinkOut } from '../workers/codec.worker'
export type { ShrinkOpts }

const pool: Worker[] = []
let seq = 0, turn = 0
const waiting = new Map<number, { resolve: (v: ShrinkOut) => void; reject: (e: Error) => void }>()
const SIZE = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))

function worker() {
  if (pool.length < SIZE) {
    const w = new Worker(new URL('../workers/codec.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ id: number; result?: ShrinkOut; error?: string }>) => {
      const p = waiting.get(e.data.id)
      if (!p) return
      waiting.delete(e.data.id)
      e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.result ?? null)
    }
    pool.push(w)
    return w
  }
  return pool[turn++ % pool.length]
}

/** Re-encode an image smaller at the same visible quality. Resolves to null when it can't be made smaller. */
export function shrinkImage(bytes: Uint8Array, type: string, opts: ShrinkOpts): Promise<ShrinkOut> {
  const id = ++seq
  const copy = bytes.slice().buffer
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker().postMessage({ id, job: { bytes: copy, type, opts } as ShrinkIn }, [copy])
  })
}

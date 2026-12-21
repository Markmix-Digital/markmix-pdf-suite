// Where the app is running. The Windows desktop app is built with VITE_DESKTOP=1 and carries every
// engine and AI model inside it, so all 34 tools work with no internet connection at all.
export const DESKTOP = import.meta.env.VITE_DESKTOP === '1'

/** Point Transformers.js at the right place for models and its engine. */
export function setupTransformers(env: any) {
  if (DESKTOP) {
    // Models are shipped in /models/<name>/… inside the app.
    env.allowRemoteModels = false
    env.allowLocalModels = true
    env.localModelPath = '/models/'
    env.useBrowserCache = false
    if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.wasmPaths = '/engines/ort/'
  } else {
    env.allowLocalModels = false
  }
}

/** Where the "objects" background-removal model lives. */
export const IMGLY_PATH = DESKTOP ? `${location.origin}/engines/imgly/` : undefined

/** One-time download wording (the desktop app never downloads). */
export const oneTime = (size: string) => (DESKTOP ? '' : ` (one time, ~${size})`)

/** Open a web link in the person's normal browser (desktop app) or a new tab (website). */
export function openExternal(url: string) {
  const t = (window as any).__TAURI__
  if (DESKTOP && t?.opener?.openUrl) { t.opener.openUrl(url).catch(() => window.open(url, '_blank')); return }
  window.open(url, '_blank', 'noopener')
}

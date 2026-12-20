/** Run qpdf (compiled to WebAssembly) on in-memory files. A fresh instance is used per call. */
export async function runQpdf(args: string[], inputs: Record<string, Uint8Array>, outputPath = '/out.pdf'): Promise<Uint8Array> {
  const [{ default: createModule }, { default: wasmUrl }] = await Promise.all([
    import('@neslinesli93/qpdf-wasm'),
    import('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url')
  ])
  const errors: string[] = []
  const qpdf = await (createModule as any)({
    locateFile: () => wasmUrl,
    print: () => {},
    printErr: (t: string) => errors.push(t)
  })
  for (const [path, data] of Object.entries(inputs)) qpdf.FS.writeFile(path, data)
  let code: number
  try {
    code = qpdf.callMain(args)
  } catch (e: any) {
    code = typeof e?.status === 'number' ? e.status : 2
  }
  // qpdf exit code 3 = success with warnings
  if (code !== 0 && code !== 3) {
    const msg = errors.join(' ')
    if (/invalid password/i.test(msg)) throw new Error('Wrong password')
    throw new Error(msg || 'The PDF could not be processed')
  }
  return qpdf.FS.readFile(outputPath) as Uint8Array
}

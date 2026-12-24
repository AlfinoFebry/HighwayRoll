import { readdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync, brotliCompressSync, constants } from 'node:zlib'

// Compress hashed build files once. No compression runs in the race server's
// event loop, and hosts that serve the original assets still work unchanged.
const dir = new URL('../dist/assets/', import.meta.url)
for (const name of await readdir(dir)) {
  if (!/\.(?:js|css)$/.test(name)) continue
  const file = await readFile(new URL(name, dir))
  const gzip = gzipSync(file, { level: 9 })
  const br = brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })
  await Promise.all([writeFile(new URL(name + '.gz', dir), gzip), writeFile(new URL(name + '.br', dir), br)])
  console.log(name, 'Brotli', br.length, 'bytes | gzip', gzip.length, 'bytes')
}

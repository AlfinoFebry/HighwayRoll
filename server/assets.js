import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' }
export async function serveAsset(request, response) {
  try {
    const url = new URL(request.url, 'http://local').pathname
    if (url === '/healthz') {
      response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
      response.end('highway-roll ok\n')
      return
    }
    const name = url === '/' ? '/index.html' : url
    if (!/^\/(?:assets\/)?[\w.-]+$/.test(name) || !mime[extname(name)]) throw Error('Missing file')
    const path = resolve(root, '.' + name)
    const asset = name.startsWith('/assets/')
    const accepted = request.headers['accept-encoding'] ?? ''
    const encodings = accepted
      .split(',')
      .map((part) => {
        const [kind, q = '1'] = part
          .trim()
          .toLowerCase()
          .split(/\s*;\s*q\s*=\s*/)
        return { kind, q: Number(q) }
      })
      .filter(({ kind, q }) => (kind === 'br' || kind === 'gzip') && q > 0)
      .sort((a, b) => b.q - a.q || Number(b.kind === 'br') - Number(a.kind === 'br'))
    let data
    if (asset && encodings.length) {
      const encoding = encodings[0].kind
      try {
        data = await readFile(path + (encoding === 'br' ? '.br' : '.gz'))
        response.setHeader('Content-Encoding', encoding)
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    if (!data) data = await readFile(path)
    if (asset) response.setHeader('Vary', 'Accept-Encoding')
    response.writeHead(200, {
      'Content-Type': mime[extname(name)],
      'Content-Length': data.length,
      'Cache-Control': asset ? 'public,max-age=31536000,immutable' : 'no-cache',
    })
    response.end(data)
  } catch {
    response.writeHead(404).end('Game file not found. Build with npm run build first.')
  }
}

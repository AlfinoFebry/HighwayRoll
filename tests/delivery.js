import assert from 'node:assert/strict'
import { createServer, get } from 'node:http'
import { once } from 'node:events'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { serveAsset } from '../server/assets.js'

// Exercise the real build with Node's raw HTTP client so the browser cannot
// silently inflate the data or conceal a broken Content-Encoding header.
const server = createServer(serveAsset).listen(0, '127.0.0.1')
await once(server, 'listening')
async function request(path, accepted = 'identity') {
  const res = await new Promise((resolve, reject) => {
    get(
      { host: '127.0.0.1', port: server.address().port, path, headers: { 'accept-encoding': accepted } },
      resolve
    ).on('error', reject)
  })
  const chunks = []
  for await (const piece of res) chunks.push(piece)
  const body = Buffer.concat(chunks)
  assert.equal(res.statusCode, 200, 'Run npm run build first')
  assert.equal(+res.headers['content-length'], body.length)
  return { body, headers: res.headers }
}
try {
  const html = await request('/')
  const urls = [...html.body.toString().matchAll(/"(\/assets\/[^"]+\.(?:css|js))"/g)].map((m) => m[1])
  assert.ok(urls.length >= 2)
  for (const url of urls) {
    const identity = await request(url, 'br;q=0, gzip;q=0')
    const br = await request(url, 'gzip, deflate, br')
    const gzip = await request(url, 'gzip, br;q=0.5')
    assert.equal(identity.headers['content-encoding'], undefined)
    assert.equal(identity.headers.vary, 'Accept-Encoding')
    assert.equal(br.headers['content-encoding'], 'br')
    assert.equal(gzip.headers['content-encoding'], 'gzip')
    assert.deepEqual(brotliDecompressSync(br.body), identity.body)
    assert.deepEqual(gunzipSync(gzip.body), identity.body)
    assert.ok(br.body.length < identity.body.length)
    assert.ok(gzip.body.length < identity.body.length)
    console.log(
      'PASS',
      url,
      'identity',
      identity.body.length,
      'gzip',
      gzip.body.length,
      'Brotli',
      br.body.length
    )
  }
} finally {
  server.close()
}

import { createServer } from 'node:http'
import { serveAsset } from './assets.js'
import { attachRaces } from './races.js'

const server = createServer(serveAsset)
attachRaces(server)
const port = Number(process.env.PORT) || 4173
const host = process.env.HOST || '127.0.0.1'
server.listen(port, host, () => console.log('Highway Roll at http://' + host + ':' + port))

import { defineConfig } from 'vite'
import { attachRaces } from './server/races.js'

function setup(server) {
  if (server.httpServer) attachRaces(server.httpServer)
}
export default defineConfig({
  plugins: [{ name: 'highway-roll-races', configureServer: setup, configurePreviewServer: setup }],
  build: { chunkSizeWarningLimit: 750 },
  server: { watch: { ignored: ['**/.checks/**'] } },
})

import react from '@vitejs/plugin-react'
import { execFile } from 'node:child_process'
import { defineConfig, type Plugin } from 'vite'

/**
 * Dev-only endpoint behind the site's "Update data" button: re-runs
 * scripts/update-data.ts, which rewrites src/data/generated/*.json, and
 * Vite then reloads the page with the new data. (The built site has no
 * server, so there the button falls back to fetching scores in the browser.)
 */
function updateDataEndpoint(): Plugin {
  return {
    name: 'nflv-update-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__nflv/update-data', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        execFile(process.execPath, ['scripts/update-data.ts'], { cwd: server.config.root }, (err, stdout, stderr) => {
          res.setHeader('Content-Type', 'application/json')
          res.statusCode = err ? 500 : 200
          res.end(JSON.stringify({ ok: !err, log: stdout + stderr }))
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths: works at football.charlesbobyrne.com and at charbobyrne.github.io/NFLVisuals/.
  base: './',
  plugins: [react(), updateDataEndpoint()],
})

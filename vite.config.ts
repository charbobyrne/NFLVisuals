import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Content Security Policy for the built site. GitHub Pages can't send headers, so it goes in a
 * <meta> tag. Scripts only come from this site; data only from the APIs below. Images may come
 * from any https host (ESPN news photos use many CDNs, and images can't run code).
 * Build only: the dev server injects inline scripts for hot reload.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self' https://site.api.espn.com https://site.web.api.espn.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    ),
})

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths: works at football.charlesbobyrne.com and at charbobyrne.github.io/NFLVisuals/.
  base: './',
  plugins: [react(), csp()],
})

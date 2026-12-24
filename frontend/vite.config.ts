import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Development only: hot reload against a running server (`npm run dev`).
// Set CWNG_DEV_BACKEND to the server's address, e.g.
//   CWNG_DEV_BACKEND=http://localhost:8083 npm run dev
// and open http://localhost:5173/app. Vite serves the frontend source with hot
// module replacement; everything else (API, sign-in, covers, readers, OPDS…) is
// forwarded to that server. Unset, `npm run dev` behaves as it always did, and
// `vite build` never reads any of this.
const devBackend = process.env.CWNG_DEV_BACKEND?.replace(/\/+$/, '') || null

// Paths Vite answers itself: the source modules, its client and HMR socket all
// live under `base`. Everything else belongs to the server.
const VITE_OWNED = /^\/static\/app\//

/** Serve the server's real /app shell, pointed at the live source.
 *
 *  The shell is not a static file: the server injects the mount prefix, version,
 *  CSRF meta tag, manifest and custom CSS into it (cps/spa.py, _render_shell).
 *  So fetch it from the server as the browser asked for it, drop the built
 *  bundle it names, and put the source entry plus Vite's client and the React
 *  refresh preamble in its place. */
function devBackendShell(backend: string): Plugin {
  return {
    name: 'cwng-dev-backend-shell',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '/'
        const isShell = /^\/app(?:[/?#]|$)/.test(url) && !url.startsWith('/app/manifest.webmanifest')
        if (req.method !== 'GET' || !isShell) return next()
        try {
          const headers: Record<string, string> = {}
          for (const [name, value] of Object.entries(req.headers)) {
            if (typeof value === 'string' && !['host', 'connection', 'accept-encoding'].includes(name)) {
              headers[name] = value
            }
          }
          // Same as the proxy below: the server builds its URLs and checks
          // origins against the address the browser actually used.
          if (req.headers.host) headers['x-forwarded-host'] = req.headers.host
          headers['x-forwarded-proto'] = 'http'
          const upstream = await fetch(backend + url, { headers, redirect: 'manual' })
          const cookies = upstream.headers.getSetCookie()
          if (cookies.length) res.setHeader('set-cookie', cookies)
          const isHtml = (upstream.headers.get('content-type') ?? '').includes('text/html')
          if (upstream.status !== 200 || !isHtml) {
            res.statusCode = upstream.status
            upstream.headers.forEach((value, name) => {
              if (!['set-cookie', 'content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(name)) {
                res.setHeader(name, value)
              }
            })
            res.end(Buffer.from(await upstream.arrayBuffer()))
            return
          }
          let html = (await upstream.text())
            .replace(/<script\b[^>]*\bsrc="[^"]*\/static\/app\/assets\/[^"]*"[^>]*><\/script>/g, '')
            .replace(/<link\b[^>]*\bhref="[^"]*\/static\/app\/assets\/[^"]*"[^>]*>/g, '')
          html = html.replace('</body>', '<script type="module" src="/src/main.tsx"></script></body>')
          html = await server.transformIndexHtml(url, html)
          res.statusCode = 200
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.setHeader('cache-control', 'no-cache')
          res.end(html)
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

export default defineConfig({
  base: '/static/app/',
  plugins: [react(), ...(devBackend ? [devBackendShell(devBackend)] : [])],
  build: { outDir: '../cps/static/app', emptyOutDir: true },
  server: devBackend
    ? {
        proxy: {
          // Everything outside Vite's own paths goes to the server. The Host
          // header is kept (changeOrigin: false) and X-Forwarded-* added, so the
          // server's redirects come back to this port and its same-origin check
          // sees the browser's own origin.
          [`^(?!${VITE_OWNED.source.slice(1)})(?!/app(?:[/?#]|$))`]: {
            target: devBackend,
            changeOrigin: false,
            xfwd: true,
            ws: true,
          },
          // The web app manifest is the one /app path the server answers itself.
          '/app/manifest.webmanifest': { target: devBackend, changeOrigin: false, xfwd: true },
        },
      }
    : undefined,
  // Reverse-proxy prefix support (#571 follow-up). base:'/static/app/' is absolute
  // and gets baked into the runtime chunk loader, so lazily-imported JS/CSS (the
  // EPUB + native readers) were requested WITHOUT the proxy mount prefix and 404'd
  // behind a subpath — those pages rendered unstyled. For JS-computed asset URLs
  // (the chunk loader / modulepreload / dynamic CSS <link>), emit a runtime
  // expression that prepends window.__CWNG_PREFIX__ (injected by the server; empty
  // at the domain root). HTML-referenced assets (index.html's module script + main
  // CSS) keep the static base — the server rewrites those in the served shell.
  experimental: {
    renderBuiltUrl(filename, { hostType }) {
      if (hostType === 'js') {
        return { runtime: `(window.__CWNG_PREFIX__||"")+"/static/app/"+${JSON.stringify(filename)}` }
      }
      // CSS url() refs (fonts/images) → relative, so they resolve against the
      // stylesheet's own (already-prefixed) /…/static/app/assets/ location behind
      // a subpath. HTML refs (index.html script/CSS) stay absolute — the shell is
      // served at <prefix>/app, not under /static/app/, and the server rewrites
      // that base in the served index.html.
      return { relative: hostType === 'css' }
    },
  },
})

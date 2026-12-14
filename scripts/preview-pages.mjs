import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const base = '/vigor-fit/'
const root = resolve('dist')
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/manifest+json', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg',
}
const port = Number(process.env.VIGOR_PREVIEW_PORT ?? 4173)
createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost')
    if (pathname === base.slice(0, -1) || pathname === '/') {
      res.writeHead(302, { location: base }).end()
      return
    }
    if (!pathname.startsWith(base)) { res.writeHead(404).end(); return }
    const file = resolve(root, decodeURIComponent(pathname.slice(base.length)) || 'index.html')
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  } catch { res.writeHead(404).end() }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${base}`))

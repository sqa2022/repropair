import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

// Serve the same page twice with different published builds of Choices.js.
// Both paths work from a checkout and from an installed npm tarball.
export async function serve(port = 0) {
  const template = await readFile(new URL('./index.html', import.meta.url), 'utf8')
  const files = new Map()
  for (const [side, version] of [
    ['before', '11.2.3'],
    ['after', '11.2.4']
  ]) {
    const root = dirname(require.resolve('choices-' + side))
    const base = '/' + version
    files.set(base, ['text/html; charset=utf-8', template.replaceAll('$VERSION', version)])
    files.set(base + '/choices.js', ['text/javascript', await readFile(join(root, 'choices.min.js'))])
    files.set(base + '/choices.css', [
      'text/css',
      await readFile(join(root, '../styles/choices.min.css'))
    ])
  }
  const server = createServer((req, res) => {
    const file = files.get(req.url)
    if (!file) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': file[0], 'Cache-Control': 'no-store' })
    res.end(file[1])
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  return { before: base + '/11.2.3', after: base + '/11.2.4', close: () => server.close() }
}

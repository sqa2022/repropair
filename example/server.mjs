import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

export async function serve(port = 0) {
  const body = await readFile(new URL('./index.html', import.meta.url))
  const server = createServer((req,res) => {
    if (!['/broken','/fixed'].includes(req.url)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(body)
  })
  await new Promise((resolve,reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  return { before: base+'/broken', after: base+'/fixed', close: () => server.close() }
}

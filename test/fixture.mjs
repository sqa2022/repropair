import { createServer } from 'node:http'

// Deterministic filter and row action for tests of the runner itself.
export async function serve() {
  const server = createServer((req, res) => {
    if (!['/broken', '/fixed'].includes(req.url)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end(`<!doctype html><title>Process list</title>
      <button id="count">Refresh</button>
      <button id="active">Active only</button>
      <button id="api">Restart API</button>
      <button id="worker">Restart worker</button>
      <output id="result">Idle</output>
      <script>
        let filtered = false
        document.querySelector('#active').onclick = () => { filtered = true }
        const result = document.querySelector('#result')
        document.querySelector('#api').onclick = () => {
          result.textContent = filtered && location.pathname === '/broken' ? 'Restarted cache' : 'Restarted API'
        }
        document.querySelector('#worker').onclick = () => { result.textContent = 'Restarted worker' }
      </script>`)
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  return { before: origin + '/broken', after: origin + '/fixed', close: () => server.close() }
}

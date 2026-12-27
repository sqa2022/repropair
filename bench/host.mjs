import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { cases } from './cases.mjs'

export async function fixtureServer(preview = false) {
  const files = new Map()
  for (const c of cases)
    for (const v of c.versions) {
      const path = '/' + v + '/'
      for (const name of [...c.scripts, ...(c.style ? [c.style] : [])]) {
        const data = await readFile(new URL('./node_modules/' + v + '/' + name, import.meta.url))
        files.set(path + name, [name.endsWith('.css') ? 'text/css' : 'text/javascript', data])
      }
      const html =
        '<!doctype html><meta charset="utf-8">' +
        (c.style ? '<link rel="stylesheet" href="' + path + c.style + '">' : '') +
        c.scripts.map((s) => '<script src="' + path + s + '"></script>').join('') +
        (preview
          ? '<style>body{background:#f6f5f2;margin:18px auto;font:18px system-ui}button,input{border:1px solid #999;background:white;font:inherit;padding:5px 10px}input#notes{width:220px}#result{font:600 28px Georgia;margin:18px 0 10px}#result:before{content:"Highlighted item   ·   "}#apply{margin-bottom:12px}#box{background:white}.choices__inner{background:white}.choices__list--dropdown .choices__item--selectable.is-highlighted{background:#222;color:white}</style>'
          : '') +
        '<body style="max-width:480px"><button id="help">Help</button><button id="close">Close</button>' +
        '<input id="notes" placeholder="Notes"><p id="tip" hidden>Use Preview to see the result.</p>' +
        '<p id="result">Ready</p>' +
        c.html +
        '<script>const result=document.querySelector("#result");' +
        'document.querySelector("#help").onclick=()=>tip.hidden=false;document.querySelector("#close").onclick=()=>tip.hidden=true;' +
        c.script +
        '</script>'
      files.set(path + c.id, ['text/html; charset=utf-8', html])
    }
  const server = createServer((req, res) => {
    const item = files.get(req.url)
    if (!item) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': item[0] })
    res.end(item[1])
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const root = 'http://127.0.0.1:' + server.address().port + '/'
  return {
    close: () => server.close(),
    journey(c) {
      const [before, after] = c.versions.map((v) => root + v + '/' + c.id)
      return {
        before,
        after,
        steps: c.steps,
        title: c.title,
        check: c.check ?? { target: '#result', broken: c.broken, fixed: c.fixed }
      }
    }
  }
}

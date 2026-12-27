import { launch, isolated } from './browser.mjs'
import { localURL, validate } from './journey.mjs'

// Runs in one disposable page. Keyboard shortcuts and clicks inside the
// recorder's shadow root never become part of the journey.
function mount(lang) {
  if (window !== window.top) return
  const zh = lang === 'zh'
  const t = (en, cn) => (zh ? cn : en)
  const shell = document.createElement('div')
  shell.id = 'repropair-recorder'
  shell.style.cssText = 'position:fixed;inset:auto 12px 14px;z-index:2147483647;pointer-events:none'
  const root = shell.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>
  *{box-sizing:border-box;font:16px/1.4 system-ui,sans-serif;color:#161616}
  aside{pointer-events:auto;background:#fff;border:1px solid #181818;box-shadow:0 4px 24px #0002;border-radius:10px;padding:12px 16px;max-width:780px;margin:auto}
  section,form{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
  strong{font-weight:700}button,input{border:1px solid #999;background:#fff;border-radius:5px;padding:6px 10px}button{cursor:pointer}
  button.primary{background:#141414;color:white}input{flex:1;min-width:110px}p{margin:6px 0;overflow-wrap:anywhere}
  #status{flex:1;min-width:120px}[hidden]{display:none!important}#outline{position:fixed;outline:3px solid #111;box-shadow:inset 0 0 0 2px #fff;pointer-events:none}
  </style><div id="outline" hidden></div><aside>
  <section><strong>ReproPair</strong><span id="status"></span>
  <button id="move">${t('Move bar', '移动面板')}</button>
  <button id="pick" class="primary">${t('Pick result', '点选结果')}</button></section>
  <p id="notice"></p>
  <form hidden><label for="correct">${t('Expected text', '正确结果')}</label><input id="correct" required autocomplete="off">
  <button id="retry" type="button">${t('Pick again', '重选')}</button>
  <button type="submit" class="primary">${t('Replay', '开始回放')}</button></form></aside>`
  document.documentElement.append(shell)
  const el = (id) => root.getElementById(id)
  const form = root.querySelector('form')
  const steps = []
  let picking = false,
    check,
    failed = false
  function status() {
    el('status').textContent = steps.length + t(' actions recorded', ' 步操作')
  }
  function fail(msg) {
    el('notice').textContent = msg
    failed = true
    el('pick').disabled = true
  }
  function selector(node) {
    if (node.id && document.querySelectorAll('#' + CSS.escape(node.id)).length === 1)
      return '#' + CSS.escape(node.id)
    for (const key of ['data-testid', 'data-test', 'data-qa', 'aria-label', 'name']) {
      const val = node.getAttribute(key)
      if (!val) continue
      const css = node.localName + '[' + key + '="' + CSS.escape(val) + '"]'
      if (document.querySelectorAll(css).length === 1) return css
    }
    const path = []
    for (let at = node; at && at !== document.documentElement; at = at.parentElement) {
      if (at.id && document.querySelectorAll('#' + CSS.escape(at.id)).length === 1) {
        path.unshift('#' + CSS.escape(at.id))
        break
      }
      const siblings = [...at.parentElement.children].filter((x) => x.localName === at.localName)
      path.unshift(
        at.localName + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(at) + 1) + ')' : '')
      )
    }
    return path.join(' > ')
  }
  function add(a) {
    const last = steps.at(-1)
    if (a.action === 'fill' && last?.action === 'fill' && a.target === last.target) steps.pop()
    steps.push(a)
    status()
  }
  function internal(e) {
    return e.composedPath().includes(shell) || !e.isTrusted
  }
  function stop(e) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  function pick() {
    if (failed) return
    picking = !picking
    form.hidden = true
    check = null
    el('outline').hidden = true
    el('notice').textContent = picking
      ? t(
          'Click the wrong text on the page. That click will be ignored.',
          '请点页面上出错的文字。这次点击不会录入。'
        )
      : ''
    el('pick').textContent = picking ? t('Cancel', '取消') : t('Pick result', '点选结果')
    el('pick').hidden = false
  }
  el('pick').onclick = pick
  el('retry').onclick = pick
  el('move').onclick = () =>
    (shell.style.inset = shell.style.top === 'auto' ? '14px 12px auto' : 'auto 12px 14px')
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!picking || internal(e)) return
      const b = e.target.getBoundingClientRect(),
        line = el('outline')
      line.hidden = false
      Object.assign(line.style, {
        left: b.left + 'px',
        top: b.top + 'px',
        width: b.width + 'px',
        height: b.height + 'px'
      })
    },
    true
  )
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup'])
    document.addEventListener(
      name,
      (e) => {
        if ((picking || check) && !internal(e)) stop(e)
      },
      true
    )
  document.addEventListener(
    'click',
    (e) => {
      if (internal(e) || failed) return
      const n = e.target
      if (check) return stop(e)
      if (picking) {
        stop(e)
        const text = n.innerText?.replace(/\s+/g, ' ').trim()
        if (!text) {
          el('notice').textContent = t('Pick a visible text result.', '请点选一段可见的结果文字。')
          return
        }
        check = { target: selector(n), kind: 'text', broken: text }
        picking = false
        el('outline').hidden = true
        el('pick').hidden = true
        el('notice').textContent = t('Observed “', '当前结果为「') + text + t('”', '」')
        form.hidden = false
        el('correct').focus()
        return
      }
      if (n.closest('select,option,textarea,input:not([type=submit],[type=button],[type=reset]),label'))
        return
      const target =
        n.closest('button,a,input,[role=button],[role=menuitem],[role=tab],[data-testid]') || n
      const a = { action: 'click', target: selector(target) }
      const label = target.getAttribute('aria-label') || target.innerText?.trim()
      if (label && label.length < 80) a.label = label
      add(a)
    },
    true
  )
  document.addEventListener(
    'input',
    (e) => {
      const n = e.target
      if (internal(e) || picking || check || failed) return
      if (
        n.isContentEditable ||
        n.matches('input[type=password],input[type=file],input[autocomplete=one-time-code]')
      )
        return fail(
          t(
            'Private or unsupported input. Close this page and use a disposable fixture.',
            '不录制密码、文件或富文本，请关闭页面后改用测试数据。'
          )
        )
      if (n.matches('textarea,input:not([type=checkbox],[type=radio])'))
        add({ action: 'fill', target: selector(n), value: n.value })
    },
    true
  )
  document.addEventListener(
    'change',
    (e) => {
      const n = e.target
      if (internal(e) || picking || check || failed) return
      if (n.matches('input[type=checkbox],input[type=radio]'))
        add({ action: n.checked ? 'check' : 'uncheck', target: selector(n) })
      if (n.matches('select[multiple]')) return fail(t('Use a single select.', '暂不录制多选框。'))
      if (n.matches('select')) add({ action: 'select', target: selector(n), value: n.value })
    },
    true
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        internal(e) ||
        picking ||
        check ||
        failed ||
        !['Enter', 'Escape', 'ArrowUp', 'ArrowDown'].includes(e.key)
      )
        return
      if (e.target.matches('input:not([type=submit],[type=button]),textarea,[role=combobox]'))
        add({ action: 'press', target: selector(e.target), value: e.key })
    },
    true
  )
  form.onsubmit = async (e) => {
    e.preventDefault()
    const fixed = el('correct').value.replace(/\s+/g, ' ').trim()
    if (!check || failed || !fixed || check.broken === fixed) {
      el('notice').textContent = t(
        'Choose a different expected result.',
        '正确结果必须和现在的结果不同。'
      )
      return
    }
    form.hidden = true
    await window.__repropairFinish({ check: { ...check, fixed }, steps })
  }
  status()
  el('notice').textContent = t(
    'Use test data. Reproduce the issue, then pick the incorrect text.',
    '请用测试数据重现问题，然后点选出错的文字。'
  )
}

export async function recordIn(browser, before, { after, lang = 'en', onReady } = {}) {
  const start = localURL(before)
  if (after) localURL(after)
  const viewport = { width: 1280, height: 820 }
  const context = await isolated(browser, start, viewport)
  try {
    const page = await context.newPage()
    let done, reject
    const recording = new Promise((yes, no) => {
      done = yes
      reject = no
    })
    await page.exposeBinding('__repropairFinish', ({ frame }, value) => {
      if (frame === page.mainFrame() && new URL(page.url()).origin === new URL(start).origin) done(value)
    })
    const response = await page.goto(start, { waitUntil: 'load' })
    if (!response?.ok() || new URL(page.url()).origin !== new URL(start).origin)
      throw Error('Cannot load the local test page')
    const init = await page.evaluateHandle(() => document)
    recording.catch(() => {})
    page.on('close', () => reject(Error('Recording cancelled')))
    page.on('framenavigated', async (frame) => {
      if (
        frame === page.mainFrame() &&
        !(await init.evaluate((doc) => doc === document).catch(() => false))
      )
        reject(Error('Recording stopped on a full navigation. Use a single-page fixture.'))
    })
    context.on('page', () => reject(Error('Recording stopped on a popup')))
    await page.evaluate(mount, lang)
    const [data] = await Promise.all([recording, onReady?.(page)])
    const inputs = {}
    for (const [i, a] of data.steps.entries())
      if (['fill', 'select'].includes(a.action)) {
        a.env = 'REPROPAIR_INPUT_' + (i + 1)
        inputs[a.env] = a.value
        delete a.value
      }
    const journey = validate({
      title: (await page.title()) || 'Browser regression',
      before: start,
      after,
      viewport,
      steps: data.steps,
      check: data.check
    })
    return { journey, inputs }
  } finally {
    await context.close()
  }
}

export async function record(before, options) {
  const browser = await launch(options.channel, false)
  try {
    return await recordIn(browser, before, options)
  } finally {
    await browser.close()
  }
}

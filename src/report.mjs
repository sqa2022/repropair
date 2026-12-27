import { readFileSync } from 'node:fs'
import { viewer } from './viewer.mjs'

const css = readFileSync(new URL('./viewer.css', import.meta.url), 'utf8')
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const describe = (a) =>
  a.label || [a.action, a.target, a.action === 'press' ? a.value : ''].join(' ').trim()

const md = (s) =>
  String(s)
    .replace(/\s+/g, ' ')
    .replace(/([\\`*_\[\]<>#|~])/g, '\\$1')
const arrow =
  '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M7 3l7 7-7 7"/></svg>'
const tick =
  '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="8.5"/><path d="m5.8 10 2.9 3 5.6-6"/></svg>'

function deletionReason(j, f, id) {
  const signature = f.kept.filter((i) => i !== id).join(',')
  const status = f.history?.find((x) => x.ids.join(',') === signature)?.status || ''
  const build = status.startsWith('after/') ? 'The patched build' : 'The old build'
  if (status.includes('blocked-step-'))
    return build + ' cannot perform “' + describe(j.steps[Number(status.split('-').pop()) - 1]) + '”.'
  if (status === 'before/opposite') return 'The old build returns the expected value.'
  if (status === 'after/opposite') return 'The patched build still shows the bug.'
  if (status === 'before/different') return 'The old build gives a different result.'
  if (status === 'after/different') return 'The patched build gives a different result.'
  if (status === 'before/no-exception') return 'The exception disappears.'
  if (status.includes('unstable')) return 'Replays disagree. Keep this step.'
  if (status.endsWith('/missing')) {
    if (j.check.kind === 'attribute')
      return build + ' has no ' + j.check.attribute + ' attribute on ' + j.check.target + '.'
    return build + ' has no visible match for ' + j.check.target
  }
  if (status.endsWith('/check')) return build + ' never reached the check.'
  if (status.endsWith('/page-error')) return build + ' throws an unexpected exception.'
  return status || 'Not checked'
}

export function brief({ journey: j, found: f, confirm }) {
  return [
    '# ' + md(j.title),
    '',
    ...(j.setup.length ? ['## Setup', '', ...j.setup.map((a) => '- ' + md(describe(a))), ''] : []),
    '## Steps to reproduce',
    '',
    ...(f.kept.length
      ? f.kept.map((i, k) => k + 1 + '. ' + md(describe(j.steps[i])))
      : ['Check on load.']),
    '',
    '- Observed — ' + md(JSON.stringify(j.check.broken)),
    '- Expected — ' + md(JSON.stringify(j.check.fixed)),
    '- Check — ' + md(j.check.target) + ' (' + j.check.kind + ')',
    '',
    j.after
      ? 'Confirmed on both builds × ' + confirm
      : 'Reproduced on the original build only × ' + confirm,
    ...(f.limited ? ['Search budget reached.'] : []),
    '',
    '[ReproPair](https://github.com/sqa2022/repropair)',
    ''
  ].join('\n')
}

export function report(result) {
  const { journey: j, found: f, confirm, frames = {}, targets = {}, opens } = result

  const e = escape
  const selected = new Set(f.kept)
  const n = f.kept.length
  const verify = f.strategy === 'verify'
  const pictures = !!frames.before?.length
  const live = pictures && n > 0
  const name = (side) => (side === 'before' ? 'Before' : j.after ? 'After' : 'Expected, untested')
  const tab = (label, i) =>
    '<button data-index="' +
    i +
    '" aria-pressed="' +
    (i === n) +
    '">' +
    (i ? '<span class="num">' + i + '.</span> ' : '') +
    e(label) +
    '</button>'
  const tabs = tab('Start', 0) + f.kept.map((id, k) => tab(describe(j.steps[id]), k + 1)).join('')
  const pct = (v, size) => Math.max(0, Math.min(100, (100 * v) / size)).toFixed(3) + '%'
  function target(side, i) {
    const b = targets[side]?.[i]
    if (!b || i === n || b.width <= 0 || b.height <= 0) return ''
    const { width: w, height: h } = j.viewport
    return (
      '<div class="box" style="left:' +
      pct(b.x, w) +
      ';top:' +
      pct(b.y, h) +
      ';width:' +
      pct(b.width, w) +
      ';height:' +
      pct(b.height, h) +
      '"><span>' +
      (i + 1) +
      '</span></div>'
    )
  }
  function column(side) {
    const output = side === 'before' ? j.check.broken : j.check.fixed
    const stills = (frames[side] || [])
      .map(
        (buf, i) =>
          '<figure class="frame" data-frame="' +
          i +
          '" ' +
          (i === n ? '' : 'hidden') +
          '><img class="zoom" tabindex="0" role="button" alt="' +
          name(side) +
          ' · ' +
          i +
          '" src="data:image/jpeg;base64,' +
          buf.toString('base64') +
          '">' +
          target(side, i) +
          '</figure>'
      )
      .join('')
    return (
      '<article><div class="caption"><h2>' +
      name(side) +
      '</h2><span class="value">' +
      e(JSON.stringify(output)) +
      '</span></div>' +
      stills +
      '</article>'
    )
  }
  const table = (rows, klass = '') =>
    '<table class="' +
    klass +
    '">' +
    rows.map(([k, v]) => '<tr><td>' + e(k) + '</td><td>' + e(v) + '</td></tr>').join('') +
    '</table>'
  const steps = j.steps
    .map((a, i) => '<li class="' + (selected.has(i) ? 'keep' : 'drop') + '">' + e(describe(a)) + '</li>')
    .join('')
  const simpleActions =
    '<ol>' + f.kept.map((id) => '<li>' + e(describe(j.steps[id])) + '</li>').join('') + '</ol>'
  const attempts = (f.history || []).map((row, i) => [
    i + 1 + ' · ' + row.status,
    row.ids.map((id) => id + 1).join(', ') || '∅'
  ])
  const probe = verify ? 'Replay only' : f.limited ? 'Partial search' : 'Search log'
  const skipped = f.kept.map((id, i) => [i + 1 + '. ' + describe(j.steps[id]), deletionReason(j, f, id)])
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${e(j.title)} · ReproPair</title>
<style>${css}</style>
<main><header><div class="brand"><svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="#171717" stroke-width="2.4"><rect x="2" y="5" width="11" height="20" rx="2"/><rect x="17" y="5" width="11" height="20" rx="2"/><path d="M5 15h5m10 0h5m-2.5-2.5v5"/></svg>ReproPair</div>
<div class="actions"><button id="copy"><span>Copy steps</span></button><button id="download">Save Markdown</button></div></header>
<div class="title-row"><h1>${e(j.title)}</h1><span class="metrics">${verify ? '' : j.steps.length + ' → '}${n} ${n === 1 ? 'step' : 'steps'}</span></div>
${f.limited ? '<p class="warning">Candidate budget exhausted. Further cuts may be possible.</p>' : ''}
${
  live
    ? `<div class="bar"><nav class="tabs">${tabs}</nav><div class="controls">
<button id="prev" aria-label="Previous" style="transform:rotate(180deg)">${arrow}</button>
<button id="play" class="play"><span>Play</span></button>
<button id="next" aria-label="Next">${arrow}</button></div></div>`
    : simpleActions
}
<section>${column('before')}${column('after')}</section>
<div class="meta"><h2>${tick}${confirm}/${confirm} ${j.after ? 'paired replays' : 'before-only replays'}</h2>
${live ? '<b id="caption" aria-live="polite"></b>' : ''}
<code>${e(j.check.target)} · ${e(j.check.kind)}</code></div>
${j.setup.length ? '<details open><summary>Setup</summary><ol>' + j.setup.map((a) => '<li>' + e(describe(a)) + '</li>').join('') + '</ol></details>' : ''}
${n && !verify ? '<details open><summary>Effect of removing each action</summary>' + table(skipped) + '</details>' : ''}
<details><summary>Original actions · ${j.steps.length}</summary><ol>${steps}</ol></details>
<details><summary>${probe} · ${f.trials} candidates · ${opens} contexts</summary>
${verify ? '' : table(Object.entries(f.counts)) + '<p>Trial status and retained positions (1-based).</p>' + table(attempts, 'trials')}</details></main>
<dialog><button>Close</button><img id="full" alt=""></dialog>
<textarea hidden id="brief">${e(brief(result))}</textarea>
<script>(${viewer.toString()})()</script></html>`
}

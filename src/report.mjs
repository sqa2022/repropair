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
const words = (lang) => (en, cn) => (lang === 'zh' ? cn : en)
const md = (s) =>
  String(s)
    .replace(/\s+/g, ' ')
    .replace(/([\\`*_\[\]<>#|~])/g, '\\$1')
const arrow =
  '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M7 3l7 7-7 7"/></svg>'
const tick =
  '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="8.5"/><path d="m5.8 10 2.9 3 5.6-6"/></svg>'

function deletionReason(j, f, id, t) {
  const signature = f.kept.filter((i) => i !== id).join(',')
  const status = f.history?.find((x) => x.ids.join(',') === signature)?.status || ''
  const build = status.startsWith('after/') ? t('The patched build', '新版') : t('The old build', '旧版')
  if (status.includes('blocked-step-'))
    return (
      build +
      t(' cannot perform “', '无法执行「') +
      describe(j.steps[Number(status.split('-').pop()) - 1]) +
      t('”.', '」。')
    )
  if (status === 'before/opposite')
    return t('The old build already gives the right answer.', '旧版也得到了正确结果。')
  if (status === 'after/opposite')
    return t('The patched build still shows the bug.', '新版仍然出现原错。')
  if (status === 'before/different')
    return t('The old build gives a different result.', '旧版出现了另一种结果。')
  if (status === 'after/different')
    return t('The patched build gives a different result.', '新版没有得到预期结果。')
  if (status === 'before/no-exception') return t('The exception disappears.', '原来的异常消失了。')
  if (status.includes('unstable'))
    return t('Replays disagree. Keep this step.', '多次回放不一致，保留这一步。')
  if (status.endsWith('/missing')) return build + t(' has no readable result.', '没有可读取的结果。')
  if (status.endsWith('/check')) return build + t(' never reached the check.', '没能完成检查。')
  if (status.endsWith('/page-error'))
    return build + t(' throws an unexpected exception.', '抛出了意外异常。')
  return status || t('Not checked', '未检查')
}

export function brief({ journey: j, found: f, confirm }, lang = 'en') {
  const t = words(lang)
  return [
    '# ' + md(j.title),
    '',
    ...(j.setup.length
      ? ['## ' + t('Setup', '准备操作'), '', ...j.setup.map((a) => '- ' + md(describe(a))), '']
      : []),
    '## ' + t('Steps to reproduce', '复现步骤'),
    '',
    ...(f.kept.length
      ? f.kept.map((i, k) => k + 1 + '. ' + md(describe(j.steps[i])))
      : [t('Check on load.', '加载页面后直接检查。')]),
    '',
    '- ' + t('Observed', '实际结果') + ' — ' + md(JSON.stringify(j.check.broken)),
    '- ' + t('Expected', '预期结果') + ' — ' + md(JSON.stringify(j.check.fixed)),
    '- ' + t('Check', '检查项') + ' — ' + md(j.check.target) + ' (' + j.check.kind + ')',
    '',
    j.after
      ? t('Confirmed on both builds', '两个版本均已确认') + ' × ' + confirm
      : t('Reproduced on the original build only', '仅验证旧版') + ' × ' + confirm,
    ...(f.limited ? [t('Search budget reached.', '搜索次数已用完。')] : []),
    '',
    '[ReproPair](https://github.com/sqa2022/repropair)',
    ''
  ].join('\n')
}

export function report(result, lang = 'en') {
  const { journey: j, found: f, confirm, frames = {}, targets = {}, opens } = result
  const t = words(lang),
    e = escape
  const selected = new Set(f.kept)
  const n = f.kept.length
  const verify = f.strategy === 'verify'
  const pictures = !!frames.before?.length
  const live = pictures && n > 0
  const name = (side) =>
    side === 'before'
      ? t('Before', '修复前')
      : j.after
        ? t('After', '修复后')
        : t('Expected, untested', '预期值，未验证新版')
  const tab = (label, i) =>
    '<button data-index="' +
    i +
    '" aria-pressed="' +
    (i === n) +
    '">' +
    (i ? '<span class="num">' + i + '.</span> ' : '') +
    e(label) +
    '</button>'
  const tabs =
    tab(t('Start', '初始状态'), 0) + f.kept.map((id, k) => tab(describe(j.steps[id]), k + 1)).join('')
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
  const probe = verify
    ? t('Replay only', '只回放')
    : f.limited
      ? t('Partial search', '搜索未完成')
      : t('Single deletions checked', '已逐一试删')
  const skipped = f.kept.map((id, i) => [
    i + 1 + '. ' + describe(j.steps[id]),
    deletionReason(j, f, id, t)
  ])
  return `<!doctype html>
<html lang="${t('en', 'zh-CN')}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${e(j.title)} · ReproPair</title>
<style>${css}</style>
<main><header><div class="brand"><svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="#171717" stroke-width="2.4"><rect x="2" y="5" width="11" height="20" rx="2"/><rect x="17" y="5" width="11" height="20" rx="2"/><path d="M5 15h5m10 0h5m-2.5-2.5v5"/></svg>ReproPair</div>
<div class="actions"><button id="copy"><span>${t('Copy steps', '复制复现步骤')}</span></button><button id="download">${t('Save Markdown', '保存 Markdown')}</button></div></header>
<div class="title-row"><h1>${e(j.title)}</h1><span class="metrics">${verify ? '' : j.steps.length + ' → '}${n} ${t(n === 1 ? 'step' : 'steps', '步')}</span></div>
${f.limited ? '<p class="warning">' + t('Candidate budget exhausted. Further cuts may be possible.', '已达到搜索预算，可能还能继续缩短。') + '</p>' : ''}
${
  live
    ? `<div class="bar"><nav class="tabs">${tabs}</nav><div class="controls">
<button id="prev" aria-label="${t('Previous', '上一步')}" style="transform:rotate(180deg)">${arrow}</button>
<button id="play" class="play"><span>${t('Play', '播放')}</span></button>
<button id="next" aria-label="${t('Next', '下一步')}">${arrow}</button></div></div>`
    : simpleActions
}
<section>${column('before')}${column('after')}</section>
<div class="meta"><h2>${tick}${confirm}/${confirm} ${j.after ? t('paired replays', '双版本复验通过') : t('before-only replays', '仅验证旧版')}</h2>
${live ? '<b id="caption" aria-live="polite"></b>' : ''}
<code>${e(j.check.target)} · ${e(j.check.kind)}</code></div>
${j.setup.length ? '<details open><summary>' + t('Setup', '准备操作') + '</summary><ol>' + j.setup.map((a) => '<li>' + e(describe(a)) + '</li>').join('') + '</ol></details>' : ''}
${n && !verify ? '<details open><summary>' + t('What happens if you skip a step?', '少做一步会怎样？') + '</summary>' + table(skipped) + '</details>' : ''}
<details><summary>${t('Original actions', '原始操作')} · ${j.steps.length}</summary><ol>${steps}</ol></details>
<details><summary>${probe} · ${f.trials} ${t('candidates', '组候选')} · ${opens} ${t('contexts', '个隔离环境')}</summary>
${verify ? '' : table(Object.entries(f.counts)) + '<p>' + t('Trial and result on the left. Retained original positions on the right.', '左侧为尝试编号和结果，右侧为保留的原始步骤编号。') + '</p>' + table(attempts, 'trials')}</details></main>
<dialog><button>${t('Close', '关闭')}</button><img id="full" alt=""></dialog>
<textarea hidden id="brief">${e(brief(result, lang))}</textarea>
<script>(${viewer.toString()})()</script></html>`
}

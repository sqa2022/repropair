const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const describe = a => a.label || [a.action, a.target, a.action === 'press' ? a.value : ''].join(' ').trim()

export function report({ journey:j, found:f, frames, confirm, opens }, lang = 'en') {
  const zh = lang === 'zh'
  const t = (en,cn) => zh ? cn : en
  const paired = !!j.after
  const shown = !!frames.before
  const n = f.kept.length
  const selected = new Set(f.kept)
  const reasons = f.kept.map(id => {
    const signature = f.kept.filter(i=>i!==id).join(',')
    const status = f.history?.find(x=>x.ids.join(',')===signature)?.status || ''
    let reason = t('Not checked','未检查')
    if (status.includes('blocked-step-')) {
      const blocked = Number(status.split('-').pop()) - 1
      reason = t('Cannot perform “','无法执行「') + describe(j.steps[blocked]) + t('”.','」。')
    }
    else if (status === 'before/opposite') reason = t('The old build already gives the right answer.','旧版也给出正确结果，原错消失。')
    else if (status === 'after/opposite') reason = t('The new build shows the original bug.','新版仍然出现原错。')
    else if (status === 'before/different') reason = t('The old build gives a different result.','旧版没有出现指定错误。')
    else if (status === 'after/different') reason = t('The new build gives a different result.','新版未得到预期结果。')
    else if (status) reason = status
    return '<tr><td>'+escape(describe(j.steps[id]))+'</td><td>'+escape(reason)+'</td></tr>'
  }).join('')
  const first = [{label:t('Start','初始状态')}, ...f.kept.map(i => j.steps[i])]
  const tabs = first.map((a,i) => '<button data-index="'+i+'" aria-pressed="'+(i===n)+'">'+(i ? i+'. ' : '')+escape(describe(a))+'</button>').join('')
  const column = key => {
    const before = key === 'before'
    const heading = before ? t('Before','修复前') : t('After','修复后')
    const expected = before ? j.check.broken : j.check.fixed
    const images = (frames[key] || []).map((data,i)=>'<img alt="'+heading+' · '+i+'" data-frame="'+i+'" '+(i===n?'':'hidden')+' src="data:image/jpeg;base64,'+data.toString('base64')+'">').join('')
    return '<article><h2>'+heading+'</h2>'+images+'<p>'+t('Final result','最终结果')+'　<b>'+escape(JSON.stringify(expected))+'</b></p></article>'
  }
  const output = paired ? column('after') : '<article><h2>'+t('Expected (untested)','预期值（未测修复版）')+'</h2><p>'+escape(JSON.stringify(j.check.fixed))+'</p></article>'
  const short = f.kept.map(i => '<li>'+escape(describe(j.steps[i]))+'</li>').join('')
  const list = j.steps.map((a,i) => '<li class="'+(selected.has(i)?'keep':'drop')+'">'+escape(describe(a))+'</li>').join('')
  const counts = Object.entries(f.counts).map(([k,v])=>'<tr><td>'+escape(k)+'</td><td>'+v+'</td></tr>').join('')
  return `<!doctype html>
<html lang="${zh?'zh-CN':'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${escape(j.title)} · ReproPair</title>
<style>
*{box-sizing:border-box}body{background:#fff;color:#181818;font:17px/1.55 system-ui,-apple-system,sans-serif;margin:0}
main{width:min(1130px,93%);margin:24px auto 50px}header,nav,.meta{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
header{justify-content:space-between;border-bottom:2px solid;padding-bottom:12px}header strong{font:700 20px ui-monospace,monospace}
h1{font:600 clamp(30px,4vw,47px)/1.2 Georgia,"Songti SC",serif;letter-spacing:-.025em;margin:22px 0 16px}h2{font-size:19px;margin:12px 0}
button{font:inherit;font-weight:500;padding:8px 15px;border:1px solid #aaa;border-radius:5px;background:#fff;cursor:pointer;text-align:left;color:inherit;overflow-wrap:anywhere}
button[aria-pressed=true]{color:white;background:#181818;border-color:#181818}button:hover{box-shadow:0 0 0 1px #222}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px;margin:10px 0 0}img{display:block;width:100%;height:auto;border:1px solid #ccc}img[hidden]{display:none}
article p{margin:9px 0 14px}.meta{border-block:1px solid #aaa;padding:13px 0;justify-content:space-between}
details{padding:13px 0;border-bottom:1px solid #ccc}summary{cursor:pointer;font-weight:550}
ol{margin-bottom:6px;padding-left:36px}li{padding:3px 4px}.drop{color:#626262;text-decoration:line-through}.keep{font-weight:650}
td{border-bottom:1px solid #ddd;padding:5px 24px 5px 0}code{font:16px ui-monospace,monospace}p,li,h1,code{overflow-wrap:anywhere}
@media(max-width:730px){section{grid-template-columns:1fr;gap:0}main{width:92%}button{padding:7px 10px}}
</style>
<main><header><strong>ReproPair</strong><span>${j.steps.length} → ${n} ${t(n===1?'step':'steps','步')} · ${confirm}/${confirm} ${paired?t('paired replays','双版本确认'):t('before-only replays','仅验证旧版')}</span></header>
<h1>${escape(j.title)}</h1>
${shown?'<nav>'+tabs+'</nav>':'<ol>'+short+'</ol>'}
<section>${column('before')}${output}</section>
<div class="meta"><span>${t('Checked','检查对象')}　<code>${escape(j.check.target)} · ${escape(j.check.kind)}</code></span>
<span>${f.limited?t('Budget reached. Further cuts may be possible.','已用完搜索预算，可能还能缩短。'):t('Single-step deletion check complete','已逐步检查能否继续删除')}</span></div>
${j.setup.length?'<details open><summary>'+t('Setup','准备操作')+'</summary><ol>'+j.setup.map(a=>'<li>'+escape(describe(a))+'</li>').join('')+'</ol></details>':''}
${n?'<details open><summary>'+t('What happens if you skip a step?', '少做一步会怎样？')+'</summary><table>'+reasons+'</table></details>':''}
<details><summary>${t('Original steps','原始步骤')} · ${j.steps.length}</summary><ol>${list}</ol></details>
<details><summary>${t('Search log','搜索记录')} · ${f.trials} ${t('sequences','组序列')} · ${opens} ${t('browser contexts','个隔离环境')}</summary><table>${counts}</table>
<p>${t('Counts group candidates by the first unsuccessful side. Action indices in search.json start at zero.','统计按最先不符合要求的版本分组。search.json 中的步骤从 0 编号。')}</p></details>
</main>
<script>
document.querySelectorAll('button[data-index]').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('button[data-index]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))
  document.querySelectorAll('img').forEach(x=>x.hidden=x.dataset.frame!==b.dataset.index)
})
</script></html>`
}

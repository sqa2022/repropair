export function viewer() {
  const $ = (s) => document.querySelector(s)
  const all = (s) => [...document.querySelectorAll(s)]
  const tabs = all('button[data-index]')
  const zh = document.documentElement.lang === 'zh-CN'
  const t = (en, cn) => (zh ? cn : en)
  const dialog = $('dialog')
  const body = $('#brief').textContent
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }))
    a.download = 'repro.md'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  $('#download').onclick = download
  $('#copy').onclick = async () => {
    const label = $('#copy span')
    const text = label.textContent
    try {
      await navigator.clipboard.writeText(body)
      label.textContent = t('Copied', '已复制')
    } catch {
      download()
      label.textContent = t('Saved .md', '已下载')
    }
    setTimeout(() => (label.textContent = text), 1800)
  }
  let index = tabs.length - 1,
    timer
  function stop() {
    if (!tabs.length) return
    clearInterval(timer)
    timer = null
    $('#play span').textContent = t('Play', '播放')
  }
  function show(i, follow = true) {
    index = Math.max(0, Math.min(i, tabs.length - 1))
    tabs.forEach((tab, k) => tab.setAttribute('aria-pressed', String(k === index)))
    all('figure').forEach((frame) => (frame.hidden = Number(frame.dataset.frame) !== index))
    $('#prev').disabled = index === 0
    $('#next').disabled = index === tabs.length - 1
    const tab = tabs[index]
    if (follow) {
      const pos = tab.parentNode
      pos.scrollLeft = tab.offsetLeft - pos.offsetLeft - pos.clientWidth / 2 + tab.clientWidth / 2
    }
    const atEnd = index === tabs.length - 1
    all('.value').forEach((label) => (label.hidden = !atEnd))
    $('#caption').textContent = atEnd
      ? t('Final state', '最终结果')
      : t('Next action: ', '下一步　') + tabs[index + 1].textContent.trim()
    if (atEnd) stop()
  }
  function jump(i) {
    stop()
    show(i)
  }
  tabs.forEach((b, i) => (b.onclick = () => jump(i)))
  $('#prev').onclick = () => jump(index - 1)
  $('#next').onclick = () => jump(index + 1)
  $('#play').onclick = () => {
    if (timer) return stop()
    if (index === tabs.length - 1) show(0)
    $('#play span').textContent = t('Pause', '暂停')
    timer = setInterval(() => show(index + 1), 1450)
  }
  document.addEventListener('keydown', (e) => {
    if (!tabs.length || dialog.open || e.altKey || e.ctrlKey || e.metaKey) return
    if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      jump(index + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  })
  all('.zoom').forEach((img) => {
    const open = () => {
      stop()
      $('#full').src = img.src
      $('#full').alt = img.alt
      dialog.showModal()
    }
    img.onclick = open
    img.onkeydown = (e) => {
      if (e.key === 'Enter') open()
    }
  })
  dialog.onclick = () => dialog.close()
  if (tabs.length) show(index)
}

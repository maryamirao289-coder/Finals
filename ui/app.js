import { call, read, base64, store, ask, structured, cancel } from './bridge.js'
import {
  day,
  days,
  id,
  minutes,
  normalize,
  daily,
  plan,
  levels,
  mastery,
  evidence,
  priority,
  wrong,
  search,
  checkQuestion,
  checkGrade,
  equal,
  numeric,
  valid,
  fingerprint,
  seal,
  command,
} from './rules.js'
import { source, parse, pageImage, mergeTopics } from './docs.js'
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  app = $('#app'),
  panel = $('#panel')
const E = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const icon = (name) => (name ? `<i data-lucide="${name}"></i>` : '')
const btn = (label, act, cls = '', ico = '', disabled = false) =>
  `<button type="button" title="${E(label)}" data-act="${E(act)}" class="${cls}" ${disabled ? 'disabled' : ''}>${icon(ico)}<span>${E(label)}</span></button>`
const tool = (label, act, ico) =>
  `<button class="icon" title="${E(label)}" aria-label="${E(label)}" data-act="${E(act)}">${icon(ico)}</button>`
const prose = (t) => `<div class="prose">${E(t)}</div>`,
  sub = (t) => `<small>${E(t)}</small>`
const input = (name, label, value = '', type = 'text', attrs = '') =>
  `<label>${label}<input id="${name}" type="${type}" value="${E(value)}" ${attrs}></label>`
const options = (items, value) =>
  items.map(([x, y]) => `<option value="${E(x)}" ${x === value ? 'selected' : ''}>${E(y)}</option>`).join('')
const join = (a) => a.join(''),
  row = (left, right = '') => `<div class="row"><div class="grow">${left}</div>${right}</div>`
const pics = (a = []) =>
  join(
    a
      .filter((x) => /^[\da-f]{64}\.(png|webp|jpg|jpeg)$/.test(x))
      .map((f) => `<img data-file="${f}" alt="原图" loading="lazy">`),
  )
const names = ['今日', '课程', '学习', '练习', '复习'],
  icons = ['calendar-days', 'library', 'book-open', 'pencil-line', 'rotate-ccw']
const themes = ['跟随系统', '浅色', '深色'],
  roles = ['考试范围', '试卷', '作业', '课件', '教材']
const empty = () => ({ courses: [], config: { url: '', model: '', theme: 0, hot: 'Alt+Q' }, page: 0 })
let S = empty(),
  hasKey = false,
  busy = '',
  retry = null,
  queue = Promise.resolve(),
  pendingFiles = [],
  pendingSnap,
  saveTimer,
  tipTimer,
  importCount = 0
let scratch = null,
  modal = '',
  nextAI,
  tab = 0,
  picked = '',
  started = 0,
  activity = Date.now(),
  last = Date.now(),
  narrow = matchMedia('(max-width:1020px)')
let C = () => S.courses.find((c) => c.id === S.current) || S.courses[0],
  T = (c, k) => c.topics.find((x) => x.id === k),
  D = () => daily(S)

function math(el) {
  if (!el) return
  renderMathInElement(el, {
    throwOnError: false,
    trust: false,
    maxExpand: 500,
    maxSize: 20,
    ignoredClasses: ['katex', 'katex-display'],
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '\\(', right: '\\)', display: false },
      { left: '$', right: '$', display: false },
    ],
  })
}
const lazy = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries)
    if (isIntersecting) {
      lazy.unobserve(target)
      fill(target)
    }
})
async function fill(img) {
  try {
    img.src = await read(img.dataset.file)
  } catch {
    img.alt = '来源已移除'
  }
}
function polish(el) {
  lucide.createIcons({ attrs: { 'aria-hidden': 'true' } })
  math(el)
  el.querySelectorAll('img[data-file]').forEach((i) => lazy.observe(i))
}
function theme() {
  let mode = S.config.theme
  document.documentElement.dataset.mode =
    mode === 2 || (!mode && matchMedia('(prefers-color-scheme:dark)').matches) ? 'dark' : 'light'
}
matchMedia('(prefers-color-scheme:dark)').onchange = theme
function tip(text, action, fn) {
  clearTimeout(tipTimer)
  const n = $('#notice')
  ;(panel.open ? panel : document.body).append(n)
  n.textContent = text
  if (fn) {
    const b = document.createElement('button')
    b.textContent = action
    b.onclick = () => {
      n.replaceChildren()
      fn()
    }
    n.append(b)
  }
  tipTimer = setTimeout(() => n.replaceChildren(), fn ? 9500 : 4500)
}
function show(type, title, body, wide = false) {
  modal = type
  panel.className = wide ? 'wide' : ''
  document.body.append($('#notice'))
  panel.innerHTML = `<div class="head"><h2>${E(title)}</h2>${tool('关闭', 'close', 'x')}</div>` + body
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
  polish(panel)
}
function close() {
  modal = ''
  document.body.append($('#notice'))
  panel.close()
  panel.replaceChildren()
}
panel.oncancel = (e) => {
  e.preventDefault()
  close()
}
function save() {
  clearTimeout(saveTimer)
  return call('save', JSON.stringify(S)).catch((e) => {
    tip('保存失败，请检查磁盘空间', '重试', save)
    throw e
  })
}
function later() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 260)
}
function recordDuration(a) {
  const name = { intro: '辨认', example: '示范', question: '练习', feedback: '纠错' }[a.phase]
  if (a.ms >= 30000 && name) {
    const times = (S.times ??= {})
    ;(times[name] ??= []).push(Math.max(1, Math.round(a.ms / 60000)))
  }
  a.ms = 0
}
function scrollSave() {
  const l = $('.lesson'),
    m = $('#messages'),
    a = C()?.session
  if (l && a && l.dataset.sid === a.id) {
    a.scroll = l.scrollTop
    if (m) a.right = m.scrollTop
  }
}
function go(page, c = C()) {
  scrollSave()
  S.page = page
  S.current = c?.id
  S.detail = false
  picked = ''
  render()
  save()
}
function render() {
  theme()
  let c = C(),
    exam = activeExam(),
    p = S.page
  if (exam) {
    c = exam
    S.current = c.id
    p = S.page = 3
  }
  const links = names.map((name, i) => btn(name, 'go:' + i, i === p ? 'on' : '', icons[i], !!exam && i !== 3))
  const nav = `<nav class="${S.slim ? 'slim' : ''}"><strong><span>Finals</span>${tool('折叠侧栏', 'slim', 'panel-left')}</strong>${join(links)}${btn('设置', 'settings', '', 'settings-2', !!exam)}</nav>`
  const content = !c
    ? `<div class="empty">${btn('添加课程', 'add', 'primary', 'plus')}</div>`
    : [today, courses, study, practice, review][p](c)
  lazy.disconnect()
  app.innerHTML = nav + '<main>' + content + '</main>'
  polish(app)
  status()
  if (p === 2 && c?.session) {
    const a = c.session,
      l = $('.lesson'),
      m = $('#messages')
    if (l) l.scrollTop = a.scroll || 0
    if (m) m.scrollTop = a.right ?? m.scrollHeight
  }
  if ($('#answer')) math($('#preview'))
}
function status() {
  $('#status')?.remove()
  if (!busy && !retry) return
  const n = document.createElement('div')
  n.id = 'status'
  n.innerHTML = busy
    ? E(busy) + ' ' + btn('停止', 'cancel', 'link')
    : E(retry.message) + ' ' + btn('重试', 'retry', 'link') + btn('关闭', 'dismiss', 'link')
  ;(panel.open ? panel : document.body).append(n)
}
function run(label, fn) {
  if (busy) {
    tip('正在处理，可先停止当前请求')
    return
  }
  if (!navigator.onLine) {
    retry = { message: '当前离线，联网后可继续', fn: () => run(label, fn) }
    status()
    return
  }
  if (!hasKey || !S.config.url || !S.config.model || !S.consent) {
    nextAI = () => run(label, fn)
    settings(true)
    return
  }
  busy = label
  retry = null
  status()
  return Promise.resolve()
    .then(fn)
    .catch((e) => {
      retry = { message: e.message, fn: () => run(label, fn) }
    })
    .finally(() => {
      busy = ''
      status()
      save()
    })
}
function settings(required = false) {
  if (!required) nextAI = null
  const k = S.config
  show(
    'settings',
    required ? '连接云端模型' : '设置',
    input('url', 'API 地址', k.url, 'url', 'placeholder="https://…/v1"') +
      input(
        'key',
        'API Key',
        '',
        'password',
        'autocomplete="off" placeholder="' + (hasKey ? '已安全保存，留空保留' : '输入密钥') + '"',
      ) +
      input('model', '模型', k.model) +
      sub('分析时会将相关文字或图片发送到所配置的模型。') +
      `<div class="actions">${btn(required ? '测试并继续分析' : '测试连接并保存', 'connect', 'primary')}<small id="check"></small></div>` +
      (required
        ? ''
        : `<hr><label>外观<select id="theme">${options(
            themes.map((v, i) => [i, v]),
            k.theme,
          )}</select></label>${input('hot', '截图快捷键', k.hot, 'text', 'readonly')}${btn('应用快捷键', 'register')}<hr>${sub('备份包含私人学习资料，不含 API Key。恢复前会备份现状。')}<div class="actions">${btn('备份', 'backup')}${btn('恢复', 'restore')}</div>`),
  )
}
async function connect() {
  const url = $('#url').value.trim(),
    key = $('#key').value.trim(),
    model = $('#model').value.trim(),
    el = $('#check')
  if (hasKey && !key && url !== S.config.url) return tip('更改地址时请重新输入密钥')
  el.textContent = '正在测试…'
  try {
    await ask({ url, model }, '只回复 OK', [], null, key)
    if (!el.isConnected) return
    if (key) await call('key', '', { key, url })
    hasKey = true
    Object.assign(S.config, { url, model })
    S.consent = true
    await save()
    el.textContent = '已保存'
    if (nextAI) {
      let fn = nextAI
      nextAI = null
      close()
      fn()
    }
  } catch (e) {
    el.textContent = e.message
  }
}
function countdown(c) {
  let n = days(c.date)
  return n < 0 ? '考试已结束' : n === 0 ? '今天考试' : `距考试 ${n} 天`
}
function progress(c) {
  const a = c.topics.filter((t) => !t.out)
  return a.length
    ? `已掌握 ${a.filter((t) => mastery(c, t).level >= 2).length} / ${a.length} 个考点`
    : '待分析'
}
const picker = (c) =>
  `<select id="course" aria-label="课程">${options(
    S.courses.map((x) => [x.id, x.name]),
    c.id,
  )}</select>`
function today(c) {
  let tasks = plan(S),
    d = D(),
    resume = c.session && !c.session.finished
  return `<section><div class="head"><h1>今日</h1>${sub(new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }))}</div>
 <div class="line budget">今天还有<input id="budget" value="${Math.ceil(d.left)}">分钟<div class="end">${d.left ? btn(resume ? '继续学习' : '开始学习', 'start', 'primary', 'play') : btn('结束', 'finish') + ' ' + btn('继续', 'extend', 'primary')}</div></div>
 ${S.summary ? sub(S.summary) : ''}
 ${
   tasks.length
     ? '<h2>学习安排</h2>' +
       join(
         tasks.map((a, i) => {
           const course = S.courses.find((x) => x.id === a.c)
           return row(
             `<div class="line ${i ? '' : 'current'}"><span class="index">${String(i + 1).padStart(2, '0')}</span>${E(course.name)} · ${E(T(course, a.t)?.name)}<small>${a.k}</small></div>${i ? '' : sub(a.why || '按考试日期与当前掌握情况安排')}`,
             sub(a.n + ' 分钟'),
           )
         }),
       )
     : sub(d.left ? '选择课程，分析资料或补充考试范围。' : '今天的时间已用完，草稿已保留。')
 }
 ${d.deferred ? sub('剩余时间有限，暂缓「' + d.deferred + '」等考点。') : ''}
 <h2>课程</h2>${courseRows()}</section>`
}
function courseRows() {
  return join(
    S.courses.map((c) =>
      row(
        btn(c.name, 'detail:' + c.id, 'link') + sub(countdown(c) + ' · 目标 ' + c.goal + ' 分'),
        sub(progress(c)) + tool('课程详情', 'detail:' + c.id, 'chevron-right'),
      ),
    ),
  )
}
function courseForm(c) {
  pendingFiles = []
  show(
    c ? 'edit' : 'add',
    c ? '编辑课程' : '添加课程',
    input('name', '课程名称', c?.name || '') +
      input('date', '考试日期', c?.date || day(), 'date') +
      input('goal', '目标分数', c?.goal ?? 60, 'number', 'min="0" max="100"') +
      '<label>资料</label>' +
      drop() +
      `<div id="files"></div><div class="actions">${c ? btn('删除课程', 'delete', 'danger') : ''}${btn('保存', 'saveCourse', 'primary end')}</div>`,
  )
  $('#name').focus()
}
const drop = () =>
  `<div class="drop">${btn('选择文件', 'files', '', 'paperclip')} ${btn('粘贴文字', 'text', 'link')}${sub('可拖入资料或直接粘贴截图')}</div>`
function saveCourse() {
  let name = $('#name').value.trim(),
    date = $('#date').value,
    goal = $('#goal').valueAsNumber
  if (!name || !date || !(goal >= 0 && goal <= 100)) return tip('请填写课程、日期与 0 到 100 的目标分')
  let c =
    modal === 'edit'
      ? C()
      : { id: id(), sources: [], topics: [], attempts: [], history: [], exams: [], bank: [] }
  if (modal !== 'edit') S.courses.push(c)
  Object.assign(c, { name, date, goal })
  close()
  detail(c.id)
  enqueue(c, pendingFiles)
}
function detail(k) {
  scrollSave()
  S.current = k
  S.page = 1
  S.detail = true
  render()
  save()
}
const refName = (c, r) => {
  const s = c.sources.find((x) => x.id === r.s),
    f = s?.parts[r.i]
  return f ? [s.name, f.loc, r.number].filter(Boolean).join(' · ') : '来源已移除'
}
const refs = (c, a = []) => join(a.map((r) => btn(refName(c, r), 'ref:' + r.s + ':' + r.i, 'link')))
function courses(c) {
  if (!S.detail)
    return `<section><div class="head"><h1>课程</h1>${btn('添加课程', 'add', 'primary', 'plus')}</div>${courseRows()}</section>`
  const topics = [...c.topics].sort(
    (x, y) => Number(!!x.out) - Number(!!y.out) || priority(c, y).score - priority(c, x).score,
  )
  return `<section>${btn('课程', 'go:1', 'link', 'chevron-left')}<div class="head"><h1>${E(c.name)}</h1>${btn('编辑课程', 'edit')}</div>${sub(c.date + ' · ' + countdown(c) + ' · ' + progress(c))}
 <div class="actions">${btn('分析资料', 'analyze', 'primary', 'sparkles', !c.sources.some((s) => s.parts.length))}${btn('补充考点', 'topic')}${btn('直接提问', 'general', 'link')}</div>
 ${sub('分析时会将相关文字或图片发送到所配置的模型。')}
 <h2>考试大纲</h2>${
   topics.length
     ? join(
         topics.map((t) => {
           let ev = evidence(c, t)
           return row(
             `<details><summary>${E(t.name)}　${E(t.type)}</summary>${prose(t.formula)}${prose(t.method)}${sub(ev.why)}${join(t.refs.map((r) => refs(c, [r]) + (r.points ? sub(r.points + ' 分') : '')))}${btn(t.out ? '重新纳入' : '移出范围', 'range:' + t.id, 'link')}</details>`,
             sub(t.out ? '范围外' : levels[mastery(c, t).level]) +
               btn('学习', 'learn:' + t.id, '', null, t.out),
           )
         }),
       )
     : sub('还没有考点。可手动补充或从资料分析。')
 }
 ${c.history.length ? btn('学习记录', 'history', 'link', 'history') : ''}<h2>资料</h2>${drop()}${join(c.sources.map((s) => row(btn(s.name, 'ref:' + s.id + ':0', 'link', 'file-text', !s.parts.length) + sub([s.status, s.warn, s.parts.length ? s.parts.length + ' 个位置' : '', s.analyzed ? '已提取考点' : ''].filter(Boolean).join(' · ')), btn(s.role, 'role:' + s.id, 'link') + (s.warn ? btn('重试', 'parse:' + s.id) : '') + tool('移除', 'remove:' + s.id, 'trash-2'))))}
 <div class="line"><input class="grow" id="query" placeholder="查文字、公式或题号">${btn('查找', 'search')}</div><div id="results"></div></section>`
}
function refresh(c) {
  if (C() === c && S.page === 1 && !panel.open) {
    const y = $('main').scrollTop
    render()
    $('main').scrollTop = y
  }
  later()
}
function enqueue(c, files) {
  for (const file of files) {
    importCount++
    queue = queue
      .then(async () => {
        const s = await source(file)
        if (c.sources.some((x) => x.hash === s.hash)) return tip('这份资料已在课程中')
        c.sources.push(s)
        refresh(c)
        parseQueue(c, s)
      })
      .catch((e) => tip(e.message))
      .finally(() => importCount--)
  }
}
let parsing = Promise.resolve()
function parseQueue(c, s) {
  s.status = '分析中'
  parsing = parsing
    .then(async () => {
      await parse(s)
      refresh(c)
    })
    .catch((e) => tip(e.message))
}
function receive(files) {
  if (['add', 'edit'].includes(modal)) {
    pendingFiles.push(...files)
    $('#files').textContent = pendingFiles.map((x) => x.name).join('、')
  } else if (S.page === 1 && S.detail) enqueue(C(), files)
  else if (S.page === 2 || S.page === 3) attach(files)
  else tip('请先进入课程详情')
}
function chooseFiles(cb, images = false) {
  const el = document.createElement('input')
  el.type = 'file'
  el.multiple = true
  el.accept = images
    ? 'image/png,image/jpeg,image/webp'
    : '.txt,.pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp'
  el.onchange = () => cb([...el.files])
  el.click()
}
async function viewSource(sid, index) {
  const s = C().sources.find((x) => x.id === sid),
    i = +index,
    f = s?.parts[i]
  if (!f) return tip('来源已移除')
  show(
    'source',
    s.name,
    `<div class="line">${btn('上一处', 'ref:' + sid + ':' + (i - 1), '', null, i === 0)}${sub(f.loc + ' / ' + s.parts.length)}${btn('下一处', 'ref:' + sid + ':' + (i + 1), '', null, i === s.parts.length - 1)}</div><div id="page"></div>${prose(f.text)}`,
    true,
  )
  const el = $('#page'),
    file = await pageImage(s, i)
  el.innerHTML = pics(f.pics?.length ? f.pics : [file])
  polish(el)
  later()
}

function analyze(c, thenStart = false) {
  return run('正在分析考点', async () => {
    const sorted = c.sources
      .filter((s) => s.parts.length && !s.analyzed)
      .sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role))
    if (!sorted.length) return tip('现有资料已完成分析')
    for (const s of sorted) {
      for (let start = s.cursor || 0; start < s.parts.length;) {
        let batch = [],
          length = 0,
          images = []
        while (
          start + batch.length < s.parts.length &&
          length < 9000 &&
          batch.length < 30 &&
          images.length < 3
        ) {
          let i = start + batch.length,
            f = s.parts[i]
          batch.push(i)
          length += f.text.length
          if (
            f.text.length < 25 ||
            f.pics?.length ||
            (s.role === '试卷' && f.page && /[图∫∑]/.test(f.text))
          ) {
            const file = await pageImage(s, i)
            if (file) images.push({ file, i })
          }
        }
        let parts = batch.map((i, index) => ({
          index,
          text: s.parts[i].text.slice(0, 11000),
          image: images.findIndex((x) => x.i === i),
        }))
        const prompt = `课程 ${c.name}。资料名 ${s.name}，推测角色 ${s.role}。先判断资料角色（考试范围、试卷、作业、课件、教材）。试卷和答案版若可确证属于同场，exam 填一致的年份、学期、卷别标识，否则留空。识别本批可证实的考点，合并同义名称，沿用已有名称 ${JSON.stringify(c.topics.map((t) => t.name))}。提取必要公式（含变量、条件、易错点）、特征、方法与可誊抄步骤。老师范围优先。若存在影响范围的冲突给出差异。只为独立小题提取明确分值，不分摊综合题。index 是本批片段的零基编号。图片按 image 从0起对应，-1无图。无法确认时只填 clarify 和对应 index，不猜答案。输出 {"role":"试卷","exam":"","topics":[{"name":"","type":"","formula":"","method":"","hard":false,"requires":["前置考点名"],"refs":[{"index":0,"number":"原题号","points":null}]}],"questions":[{"index":0,"stem":"原题不含答案","answer":null,"rubric":null}],"clarify":"","index":0,"conflict":"","duration":null}，duration仅试卷明确给出的分钟数。无考点可空数组。\n${JSON.stringify(parts)}`
        let result = await structured(
          S.config,
          prompt,
          images.map((x) => x.file),
          (x) =>
            Array.isArray(x.topics) &&
            x.topics.every(
              (t) =>
                typeof t.name === 'string' &&
                t.name.trim() &&
                ['type', 'formula', 'method'].every((k) => typeof t[k] === 'string') &&
                Array.isArray(t.refs) &&
                t.refs.length &&
                t.refs.every((r) => Number.isInteger(r.index) && batch[r.index] != null) &&
                (!t.requires || Array.isArray(t.requires)),
            ) &&
            (!x.questions || Array.isArray(x.questions)),
        )
        if (!c.sources.includes(s) || !S.courses.includes(c)) return
        if (result.clarify) {
          if (C() !== c || S.page !== 1) {
            s.warn = String(result.clarify)
            throw Error('有符号待确认，请回到原课程继续分析')
          }
          const i = batch[result.index] ?? batch[0]
          await viewSource(s.id, i)
          let el = document.createElement('div')
          el.innerHTML =
            prose(result.clarify) +
            input('clarification', '确认内容') +
            btn('确认并继续', 'clarify:' + s.id + ':' + i, 'primary')
          panel.insertBefore(el, $('#page'))
          return
        }
        if (!start && !s.explicitRole && roles.includes(result.role)) {
          s.role = result.role
          if (
            s.role === '试卷' &&
            typeof result.exam === 'string' &&
            result.exam.trim() &&
            !c.sources.some((other) => other !== s && other.exam === s.exam)
          )
            s.exam = result.exam.trim()
        }
        if (result.conflict) s.warn = String(result.conflict)
        if (result.duration > 0 && result.duration <= 600 && Number.isInteger(result.duration))
          s.duration = result.duration
        for (let q of result.questions || [])
          if (Number.isInteger(q.index) && batch[q.index] != null && typeof q.stem === 'string') {
            const f = s.parts[batch[q.index]]
            ;(f.originals ??= []).push({ stem: q.stem, answer: q.answer, rubric: q.rubric })
          }
        mergeTopics(c, s, batch, result)
        start += batch.length
        s.cursor = start
        refresh(c)
        await save()
      }
      s.analyzed = true
      refresh(c)
    }
    const scope = c.sources.filter((s) => s.role === '考试范围' && s.analyzed).at(-1)
    if (scope) {
      const other = c.topics.filter((t) => !t.manual && !t.refs.some((r) => r.s === scope.id))
      if (
        other.length &&
        C() === c &&
        confirm(
          '最新范围「' +
            scope.name +
            '」未列出 ' +
            other.map((t) => t.name).join('、') +
            '。将这些考点移出范围？',
        )
      )
        for (const t of other) t.out = true
    }
    refresh(c)
    tip('大纲已更新')
    if (thenStart && c.topics.some((t) => !t.out))
      setTimeout(() => {
        if (C() === c && S.page === 1 && S.detail) start(true)
      }, 0)
  })
}
function context(c, t, style = '', count = 5) {
  const pool = [
    ...(t.refs || []),
    ...search(c, t.name + ' ' + style, 10),
    ...c.sources
      .filter((x) => style.includes(x.role))
      .flatMap((x) => x.parts.slice(0, 3).map((_, i) => ({ s: x.id, i }))),
  ]
  const entries = []
  for (const r of pool) {
    const s = c.sources.find((x) => x.id === r.s),
      f = s?.parts[r.i]
    if (!f || entries.some((a) => a.f === f)) continue
    entries.push({ s, f, r })
  }
  return entries
    .sort(
      (a, b) =>
        Number(style.includes(b.s.role)) - Number(style.includes(a.s.role)) ||
        roles.indexOf(a.s.role) - roles.indexOf(b.s.role),
    )
    .slice(0, count)
}
function topic(c, name) {
  const found = c.topics.find((t) => normalize(t.name) === normalize(name))
  if (found) {
    found.out = false
    found.manual = true
    return found
  }
  const t = { id: id(), name, refs: [], deps: [], manual: true, type: '', formula: '', method: '' }
  c.topics.push(t)
  return t
}
function session(c, t, phase, extra = {}) {
  scrollSave()
  if (c.session) (c.history ??= []).push(c.session)
  const a = {
    id: id(),
    t: t.id,
    phase,
    messages: [],
    draft: '',
    images: [],
    chat: '',
    attachments: [],
    ...extra,
  }
  c.session = a
  S.current = c.id
  S.page = 2
  S.detail = false
  S.chat = !narrow.matches
  picked = ''
  render()
  save()
  return a
}
function redraw(c, a, reset = false) {
  if (c === C() && c.session === a && S.page === 2) {
    if (!reset) scrollSave()
    else a.scroll = 0
    render()
  }
  later()
}
function start(force = false) {
  let c = C()
  if (!force && c.session && !c.session.finished && days(c.date) >= 0 && !D().exclude.includes(c.id))
    return go(2, c)
  const task = plan(S)[0]
  if (!task) {
    if (days(c.date) < 0 || D().exclude.includes(c.id)) {
      go(1)
      return tip('没有可自动安排的课程，请在课程中选择考点')
    }
    if (!D().left) return tip('时间已用完，可调整剩余分钟')
    if (c.sources.some((x) => x.parts.length && !x.analyzed)) {
      detail(c.id)
      return analyze(c, true)
    }
    if (c.topics.some((t) => !t.out)) {
      if (!S.summary) S.summary = '本次已结束 · 下次从待复测考点开始'
      return go(0)
    }
    return general(c)
  }
  c = S.courses.find((x) => x.id === task.c)
  if (c.session?.t === task.t && !c.session.finished) return go(2, c)
  learn(c, T(c, task.t), task.k)
}
function general(c) {
  show(
    'general',
    '通用讲解',
    `<textarea id="scope" rows="5" placeholder="写下考试范围，或粘贴一道题"></textarea><div class="actions">${btn('开始学习', 'begin', 'primary')}</div>`,
  )
}
function learn(c, t, k) {
  if (C() !== c) go(2, c)
  const m = mastery(c, t)
  if (k === '纠错' && m.miss) {
    session(c, t, 'feedback', { q: m.miss.q, attempt: m.miss.id, draft: m.miss.draft, images: m.miss.images })
    return
  }
  if (m.level >= 1 || k === '检查' || k === '复测')
    return generate(c, t, k === '检查' ? '短检查题' : '新变式', 1)
  const a = session(c, t, 'intro', {
    intro: t.method || '',
    example: '',
    refs: evidence(c, t).refs.slice(0, 3),
  })
  explain(c, t, a, 'intro')
}
function explain(c, t, a, phase) {
  return run(phase === 'intro' ? '准备讲解' : '准备例题', async () => {
    const pool = context(c, t),
      prompt = `课程 ${c.name}，考点 ${t.name}。${phase === 'intro' ? '只讲一个必要方法：题型特征、选法、条件、符号含义，200字内。若用户提供的是一道题，直接讲解这道题。' : '示范一道典型基础例题，写清题面、代入、关键等式、得分步骤和结果。能直接誊抄。'} 不要编造出处。${JSON.stringify(pool.map((x) => x.f.text.slice(0, 1700)))}`
    const target = C() === c && c.session === a ? $('#lessonText') : null
    const selected = pool
      .filter((x) => !x.f.text.trim() && (x.f.image || x.f.pics?.length))
      .slice(0, 2)
      .map((x) => x.f.image || x.f.pics[0])

    try {
      await ask(S.config, prompt, a.snap ? [a.snap] : selected, (text) => {
        a[phase] = text
        a.incomplete = true
        later()
        if (target?.isConnected && c.session === a && a.phase === phase) {
          target.textContent = text
          math(target)
        }
      })
      a.incomplete = false
    } catch (e) {
      a.incomplete = true
      throw e
    } finally {
      redraw(c, a)
    }
  })
}
const questionSchema = `{"stem":"题面，禁止含答案或提示","type":"计算","options":[],"answer":"最终结果，选择用大写字母","steps":"完整必要步骤","rubric":"分项评分依据","max":10,"basic":true,"verified":true,"topic":"考点名","source":null}`
async function makeQuestion(
  c,
  t,
  style,
  images = [],
  exclude = [],
  exact = false,
  override = null,
  original = null,
) {
  const pool = override || context(c, t, style),
    past = original ? [] : [...c.bank.map((q) => q.stem), ...exclude].slice(-35)
  const material = pool.map(({ f, s }, i) => ({
    index: i,
    role: s.role,
    text: f.text.slice(0, 2000),
    originals: f.originals?.slice(0, 5),
  }))
  const prompt = `课程 ${c.name}，目标 ${D().goal || c.goal} 分，实际考查 ${t.name}。请求：${style}。${original ? '严格复现本次指定的完整原题，保持原条件与设问，仅题面，不含解析；无法脱离原图作答时禁止标记verified。' : exact ? '严格按提供的卷面题号、分值、难度命制一道等价变式。' : '出一道未见过的独立新变式，改变条件或设问。'}不重复旧题 ${JSON.stringify(past)}。检查新条件、定义域、可解性、单位和唯一答案。选项放options，去掉字母，多选类型写多选选择。采用老师评分标准。只有确证可解才标verified，source是所参考的材料index或null。只返回对象 ${questionSchema}。资料 ${JSON.stringify(material)}`
  let q = await structured(
    S.config,
    prompt,
    images,
    (x) =>
      checkQuestion(x) &&
      !past.some((y) => normalize(y) === fingerprint(x)) &&
      (x.source == null || (Number.isInteger(x.source) && !!pool[x.source])),
  )
  const verify = await structured(
    S.config,
    '独立重算核查此题和答案、分值、选项、题干是否泄露答案。可解且一致才返回 {"ok":true,"result":"独立计算的最终结果"}，否则 ok=false。' +
      JSON.stringify(q),
    images,
    (x) => typeof x.ok === 'boolean' && typeof x.result === 'string',
  )
  if (
    !verify.ok ||
    (numeric(verify.result) != null && numeric(q.answer) != null && !equal(verify.result, q.answer))
  )
    throw Error('题目复核有冲突，已隔离，请重新生成')
  const { stem, type, answer, steps, rubric, max } = q
  return {
    stem,
    type,
    answer,
    steps,
    rubric,
    max,
    options: Array.isArray(q.options) ? q.options : [],
    basic: q.basic !== false,
    verified: true,
    id: id(),
    teacher: !!(original?.rubric && pool[0].f.text.includes(original.rubric)),
    t: t.id,
    group: t.id,
    refs: original ? [pool[0].r] : pool[q.source]?.r ? [pool[q.source].r] : [],
    origin: original ? '资料原题' : 'AI 生成',
    style,
  }
}
function generate(c, t, style = '基础变式', n = 1, images = []) {
  if (style.includes('作业') && !c.sources.some((s) => s.role === '作业' && s.parts.length))
    return tip('未找到老师作业，请先导入或修正资料类型')
  const origin = c.session,
    originPage = S.page
  return run('正在命题并复核', async () => {
    const q = await makeQuestion(c, t, style, images)
    c.bank.push(q)
    if (C() === c && origin === c.session && S.page === originPage && !activeExam())
      openQuestion(c, t, q, n, style)
    else tip('新题已存入该课练习')
  })
}
function openQuestion(c, t, q, n = 1, style = '', repeat = false) {
  q.opened = true
  session(c, t, 'question', { q, n, style, repeat, refs: q.refs })
}
function question(q) {
  return (
    prose(q.stem) +
    (/选择|单选|多选/.test(q.type)
      ? join(q.options.map((v, i) => prose(String.fromCharCode(65 + i) + '. ' + v)))
      : '') +
    pics(q.images)
  )
}
function thumbs(list, key) {
  return `<div class="line thumbs">${join((list || []).map((f, i) => '<div>' + pics([f]) + tool('移除图片', 'detach:' + key + ':' + i, 'x') + '</div>'))}</div>`
}
function editor(a, exam = false) {
  return `<div class="compose">${thumbs(a.images, 'images')}<textarea rows="5" id="answer" ${a.attempt ? 'readonly' : ''} placeholder="写下答案，或粘贴纸上解题照片">${E(a.draft)}</textarea><div class="prose" id="preview">${E(/[$\\]/.test(a.draft) ? a.draft : '')}</div>
 <div class="actions">${tool('添加照片', 'attach:images', 'image-plus')}${exam ? '' : btn('查看答案', 'reveal', 'link') + btn('提交作答', 'submit', 'primary end', null, !!a.attempt)}</div></div>`
}
function gradeView(a) {
  let g = a?.grade
  if (!g || g.status === '待核实') return sub('待核实 · ' + (g?.reason || '尚未完成批改'))
  return `<h3>${E(g.status)} · ${a.q.teacher ? '得分' : '估分'} ${g.score} / ${a.q.max}</h3>${prose([g.error, g.reason, g.fix].filter(Boolean).join('\n'))}`
}
function solution(q) {
  return `<h3>参考答案</h3>${prose(q.answer)}${prose(q.steps)}${sub(q.rubric)}`
}
function study(c) {
  const a = c.session
  if (!a) return `<div class="empty">${picker(c)}${btn('开始学习', 'startCourse', 'primary')}</div>`
  const t = T(c, a.t),
    p = a.phase,
    q = a.q,
    attempt = c.attempts.find((x) => x.id === a.attempt)
  let body = ''
  if (p === 'intro' || p === 'example') {
    body = `<div class="prose" id="lessonText">${E(a[p] || '')}</div>${a.incomplete ? sub('内容不完整') : ''}${refs(c, a.refs)}
  <div class="actions">${!a[p] || a.incomplete ? btn('重新生成', 'explain') : btn(p === 'intro' ? '看例题' : '独立练习', 'next', 'primary', 'arrow-right')}</div>`
  } else if (p === 'question') {
    body =
      question(q) + (a.reveal ? solution(q) : '') + editor(a) + (attempt ? btn('继续批改', 'regrade') : '')
  } else if (p === 'feedback') {
    body =
      question(q) +
      `<details><summary>我的作答</summary>${prose(a.draft)}${pics(a.images)}</details>` +
      gradeView(attempt) +
      (valid(attempt)
        ? `<details><summary>查看完整答案</summary>${solution(q)}${refs(c, q.refs)}</details>`
        : '') +
      `<div class="actions">${btn('重新批改', 'regrade')}${valid(attempt) ? btn(attempt.grade.status === '正确' ? '下一步' : '订正后复测', 'next', 'primary') : btn('补充作答', 'amend', 'primary')}</div>`
  } else body = prose(a.response) + btn('重新框选', 'capture')
  return `<div class="study"><div class="lesson" data-sid="${a.id}"><div class="head">${picker(c)}<div class="line">${btn('跳过', 'skip', 'link')}${btn('结束', 'finish', 'link')}${!S.chat ? tool('追问', 'toggleChat', 'messages-square') : ''}</div></div>
 ${sub(p === 'question' ? q.origin + ' · ' + q.type + ' · ' + q.max + ' 分' : [t?.name, a.refs?.length ? '资料讲解' : '通用讲解'].join(' · '))}
 <h2>${{ intro: '辨认题型', example: '例题示范', question: '独立作答', feedback: '作答反馈', snap: a.action }[p]}</h2>
 ${pics([a.snap])}${body}${!D().left ? `<hr>时间已用完 ${btn('结束', 'finish')} ${btn('继续', 'extend')}` : ''}</div>
 ${
   S.chat
     ? `<div id="divider"></div><div class="chat"><div class="head"><h2>追问</h2>${tool('收起', 'toggleChat', 'panel-right-close')}</div>
 <div id="messages">${join(a.messages.map((m) => `<div class="message ${m.me ? 'me' : ''}">${m.pick ? sub(m.pick) : ''}${pics(m.images)}${prose(m.text)}${m.incomplete ? sub('不完整') : ''}</div>`))}</div>
 <div class="compose"><small id="picked">${E(picked.slice(0, 85))}</small>${thumbs(a.attachments, 'attachments')}<textarea id="chat" rows="3" placeholder="选中内容追问，Shift + 回车换行">${E(a.chat)}</textarea>
 <div class="actions">${tool('添加图片', 'attach:attachments', 'image-plus')}${tool('框选截图', 'capture', 'scan')}${btn('发送', 'send', 'primary end', 'arrow-up')}</div></div></div>`
     : ''
 }</div>`
}

async function grade(c, a, revise = false) {
  const q = a.q
  let g
  if (!a.draft.trim() && !a.images.length)
    g = { status: '错误', score: 0, error: '未作答', kind: '未作答', reason: '交卷时此题空白' }
  else {
    const prompt = `独立复核题目和作答。${revise ? '重新计算，上次可能误判。' : ''} 等价表达、合理近似、单位、定义域和不同正确解法均认可。只交结果时仅评价结果，不虚构过程，不授予无证据的过程分。优先老师评分点。指出第一处错误和原因，给最短修正，缺前置概念则补一条。图像模糊或来源冲突必须待核实，只问一个局部问题，score=null。返回 {"status":"正确|部分正确|错误|待核实","score":数字或null,"error":"首错","kind":"错误类别","reason":"依据","fix":"修正"}。题目 ${JSON.stringify(q)}，用户作答 ${JSON.stringify(a.draft)}`
    g = await structured(S.config, prompt, a.images, (x) => checkGrade(x, q.max))
    if (!a.images.length && equal(a.draft, q.answer) && g.status !== '正确' && g.status !== '待核实')
      g = {
        status: '正确',
        score: q.type.includes('填空') ? q.max : g.score,
        reason: '数值等价，仅确认最终结果，未核定过程分',
      }
  }
  if (a.grade) (a.revisions ??= []).push(a.grade)
  a.grade = { ...g, at: Date.now() }
  await save()
}
function submit(c, a, revise = false) {
  if (busy) return tip('请先停止当前请求，再提交')
  if (!a.draft.trim() && !a.images.length) return tip('请写下答案或添加照片')
  let record = c.attempts.find((x) => x.id === a.attempt)
  if (!record) {
    recordDuration(a)
    record = {
      id: id(),
      at: Date.now(),
      t: a.t,
      q: a.q,
      images: [...a.images],
      draft: a.draft,
      help: a.help,
      reveal: a.reveal,
      repeat: a.repeat,
    }
    c.attempts.push(record)
    a.attempt = record.id
    redraw(c, a)
    save()
  }
  return run('正在复核作答', async () => {
    await grade(c, record, revise)
    a.phase = 'feedback'
    redraw(c, a, true)
  })
}
function complete(c, a, skipped = false) {
  a.finished = true
  const d = D(),
    set = skipped ? d.skip : d.done
  if (!set.includes(a.t)) set.push(a.t)
  if (!skipped)
    S.summary =
      '已完成 ' +
      T(c, a.t).name +
      ' · 下次从' +
      (plan(S)[0]
        ? T(
            S.courses.find((x) => x.id === d.plan[0].c),
            d.plan[0].t,
          ).name
        : '复测') +
      '开始'
}
function advance(c, a) {
  recordDuration(a)
  let t = T(c, a.t)
  if (a.phase === 'intro') {
    a.phase = 'example'
    redraw(c, a, true)
    return explain(c, t, a, 'example')
  }
  if (a.phase === 'example')
    return generate(c, t, '根据示范出不同数字或条件的新题，不能重复：' + a.example, 1)
  if (a.phase === 'feedback') {
    const r = c.attempts.find((x) => x.id === a.attempt)
    if (r.grade.status !== '正确') {
      const another = plan(S).find((x) => x.t !== t.id)
      if (another && D().left >= 10 && (a.n || 1) === 1 && days(c.date) > 0) {
        a.finished = true
        const b = S.courses.find((x) => x.id === another.c)
        D().retest = { c: c.id, t: t.id }
        return learn(b, T(b, another.t), '检查')
      }
      return generate(c, t, '针对首错 ' + r.grade.error + ' 出一道短复测题', a.n || 1)
    }
    if (a.n > 1) return generate(c, t, a.style, a.n - 1)
    complete(c, a)
    if (D().retest) {
      let { c: k, t: key } = D().retest,
        b = S.courses.find((x) => x.id === k)
      delete D().retest
      if (b && T(b, key) && !T(b, key).out && !D().exclude.includes(b.id) && days(b.date) >= 0) {
        go(2, b)
        return generate(b, T(b, key), '隔题复测')
      }
    }
    return start(true)
  }
}
function budget(n) {
  if (n == null || n > 1440 || n < 0) return tip('请输入 0 到 1440 分钟')
  S.minutes = n
  D().left = n
  plan(S)
  render()
  save()
}
function change(action, c, a) {
  let before = structuredClone(D()),
    m = S.minutes,
    done = a.finished,
    p = S.page
  a.chat = ''
  if (action.op === 'skip') {
    complete(c, a, true)
    start(true)
  }
  if (action.op === 'time') {
    if (action.target) D().prefer = action.target.id
    if (action.tomorrow && action.target) D().tomorrow = action.target.id
    if (action.goal > 0 && action.goal <= 100) D().goal = action.goal
    if (
      action.tomorrow &&
      action.target &&
      action.target.date !== day(1) &&
      confirm('是否永久把' + action.target.name + '的考试日期改为明天？')
    )
      action.target.date = day(1)
    budget(action.n)
    if (action.target && action.target !== c) {
      go(2, action.target)
      if (!action.target.session) start(true)
    }
  }
  if (action.op === 'switch') {
    let b = action.target || S.courses.find((x) => x !== c && days(x.date) >= 0)
    if (!b || b === c) return tip('未找到其他课程')
    if (action.exclude) D().exclude.push(c.id)
    D().exclude = D().exclude.filter((x) => x !== b.id)
    D().prefer = b.id
    go(2, b)
    if (!b.session && b.topics.some((t) => !t.out)) start(true)
  }
  tip('安排已更新', '撤销', () => {
    S.today = before
    S.minutes = m
    a.finished = done
    c.session = a
    go(p, c)
  })
}
function send(c, a) {
  const text = a.chat.trim(),
    images = a.attachments
  if (!text && !images.length) return
  const act = command(text, S.courses)
  if (a.phase === 'question' && /^(?:请|我想)?(?:查看|看|给我|显示)(?:完整|标准)?答案/.test(text)) {
    a.chat = ''
    return dispatch('reveal')
  }
  if (act?.op === 'practice') return practiceRequest(c, T(c, a.t), text)
  if (act?.op === 'regrade') {
    const prev = [...c.history, a].reverse().find((x) => x.attempt)
    if (!prev) return tip('还没有已提交的题')
    return submit(c, prev, true)
  }
  if (act) return change(act, c, a)
  let pick = picked
  const user = { me: true, text, images, pick },
    reply = { text: '', incomplete: true }
  let added = false
  return run('正在回答', async () => {
    if (!added) {
      a.messages.push(user, reply)
      a.chat = ''
      a.attachments = []
      picked = ''
      added = true
      if (a.phase === 'question' && !a.attempt) a.help = Date.now()
    }
    redraw(c, a)
    const el = C() === c && c.session === a ? all('#messages .message .prose').at(-1) : null,
      box = el ? $('#messages') : null
    if (box) box.scrollTop = box.scrollHeight
    const ctx = {
      course: c.name,
      topic: T(c, a.t).name,
      question: a.q?.stem,
      options: a.q?.options,
      lesson: a[a.phase] || a.response,
      feedback: a.phase === 'feedback' ? c.attempts.find((x) => x.id === a.attempt)?.grade : undefined,
      draft: a.draft,
      selected: pick,
      history: a.messages.slice(-7, -2).map((m) => [m.me ? '我' : '老师', m.text.slice(-800)]),
      questionNow: text,
    }
    try {
      await ask(
        S.config,
        '就当前内容简要回答，指代不清只问一个问题。要求誊抄时只保留必要公式、代入、结果与单位。' +
          (a.phase === 'question' ? '独立作答尚未提交，不给最终答案，最多一条提示。' : '') +
          JSON.stringify(ctx),
        images.length ? images : a.snap ? [a.snap] : [],
        (v) => {
          reply.text = v
          later()
          if (el?.isConnected && box) {
            let follow = box.scrollHeight - box.scrollTop - box.clientHeight < 65
            el.textContent = v
            math(el)
            if (follow) box.scrollTop = box.scrollHeight
          }
        },
      )
      reply.incomplete = false
    } finally {
      redraw(c, a)
    }
  })
}
async function snapshot(action, bits) {
  if (activeExam()) return tip('考试期间不能使用截图辅助')
  let file = await store(bits, 'png'),
    c = C()
  if (!c) {
    if (action === '收藏') {
      pendingSnap = file
      courseForm()
      return tip('先添加课程以收藏截图')
    }
    show('snap', action, pics([file]) + '<div class="prose" id="snapResult"></div>', true)
    const fn = async () => {
      if (!$('#snapResult'))
        show('snap', action, pics([file]) + '<div class="prose" id="snapResult"></div>', true)
      let el = $('#snapResult')
      if (action === '同类题') {
        const tmp = { name: '截图', goal: 60, bank: [], sources: [] }
        const q = await makeQuestion(
          tmp,
          { id: id(), name: '截图同类题', refs: [] },
          '根据选区出独立新题，题面必须自足',
          [file],
        )
        scratch = { q, draft: '', images: [] }
        el.innerHTML =
          question(q) +
          '<textarea id="scratch" placeholder="输入作答"></textarea>' +
          btn('提交作答', 'scratch', 'primary')
        polish(el)
        return
      }
      await ask(S.config, action === '同类题' ? '出一道同类新题，不给答案。' : action, [file], (x) => {
        el.textContent = x
        math(el)
      })
    }
    return run('分析选区', fn)
  }
  if (action === '收藏') {
    if (c.sources.some((x) => x.file === file)) return tip('这张截图已收藏')
    c.sources.push({
      id: id(),
      file,
      name: '截图 ' + new Date().toLocaleString(),
      hash: file.split('.')[0],
      role: '课件',
      parts: [{ image: file, text: '', loc: '原图' }],
      status: '可用',
    })
    detail(c.id)
    return tip('已收藏')
  }
  const t = topic(c, '截图问题')
  t.out = true
  if (action === '同类题') return generate(c, t, '根据截图出一道可用纯文字独立作答的同类题', 1, [file])
  const a = session(c, t, 'snap', { action, snap: file })
  return run('分析选区', async () => {
    await ask(
      S.config,
      action === '解答' ? '只给关键步骤、结果和单位' : '讲解题型判断、原理和计算',
      [file],
      (v) => {
        a.response = v
        if (C() === c && c.session === a && S.page === 2) {
          let el = $('.lesson .prose')
          if (el) {
            el.textContent = v
            math(el)
          }
        }
      },
    )
    redraw(c, a)
  })
}
async function attach(files, key = 'images') {
  const obj = activeExam() ? currentItem(C().exam) : C()?.session
  if (!obj) return tip('请先开始答题')
  for (const f of files) {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) continue
    let file = await store(await base64(f), f.type.split('/')[1])
    if (obj.locked || (obj.attempt && key === 'images')) return tip('作答已封存')
    obj[key].push(file)
  }
  scrollSave()
  render()
  save()
}

const activeExam = () => S.courses.find((x) => x.exam?.until && !x.exam.sealed)
const currentItem = (e) => e.items[e.index]
const modes = ['专项练习', '智能练习', '错题重练', '模拟考试']
function originals(c) {
  return c.sources.flatMap((s) =>
    s.parts.flatMap((f, i) => (f.originals || []).map((q, j) => ({ s, f, i, q, j }))),
  )
}
function practice(c) {
  if (c.exam) return examView(c, c.exam)
  const list = c.topics.filter((t) => !t.out),
    unused = c.bank.filter((q) => !q.opened)
  return `<section><div class="head"><h1>练习</h1>${picker(c)}</div>
 ${join(modes.map((m, i) => row('<b>' + m + '</b>' + sub(['按考点、数量和难度出题', '优先高频错误与待复测考点', '回看原题或独立完成新变式', '整卷就绪后开始计时'][i]), btn('开始', 'practice:' + i, i ? '' : 'primary', 'arrow-right'))))}
 ${originals(c).length ? '<h2>资料原题</h2>' + join(originals(c).map(({ s, i, j }, n) => row(E(refName(c, { s: s.id, i })) + ' · ' + (j + 1), btn('独立作答', 'original:' + n)))) : ''}
 ${unused.length ? '<h2>已缓存</h2>' + join(unused.map((q) => row(E(T(c, q.t)?.name) + ' · ' + E(q.type), btn('作答', 'cached:' + q.id)))) : ''}
 ${c.exams.length ? '<h2>历次模考</h2>' + join(c.exams.map((x) => row(E(x.title) + ' · ' + new Date(x.sealed).toLocaleDateString(), btn('查看', 'examHistory:' + x.id)))) : ''}
 </section>`
}
function practiceRequest(c, t, text) {
  const m = text.match(/([一二两三四五六七八九十\d]+)\s*道/)
  let n = m ? minutes(m[1]) : 1
  if (!n || n > 30) return tip('一次可练 1 到 30 道题')
  return generate(c, t, text, n)
}
function launch(c, i) {
  const list = c.topics.filter((t) => !t.out).sort((a, b) => priority(c, b).score - priority(c, a).score)
  if (i === 2) return show('wrong', '错题重练', wrongRows(c) || sub('还没有错题'), true)
  if (i === 3) {
    const papers = c.sources.filter((s) => s.role === '试卷' && s.parts.length)
    const paper = papers[0]
    return show(
      'exam',
      '模拟考试',
      `<label>卷面依据<select id="paperSelect">${options([...papers.map((x) => [x.id, x.name]), ['', '通用模拟卷']], paper?.id || '')}</select></label>` +
        input('duration', '时长（分钟）', paper?.duration || 90, 'number') +
        input('count', '通用卷题数', 5, 'number') +
        '<div class="actions">' +
        btn('准备试卷', 'prepare', 'primary') +
        '</div>',
    )
  }
  if (i === 1 && list.length) return generate(c, list[0], '针对薄弱环节的独立变式')
  show(
    'target',
    modes[i],
    `<label>考点<select id="target">${options(
      list.map((t) => [t.id, t.name]),
      list[0]?.id,
    )}</select></label>` +
      input('wish', '练习要求', '', 'text', 'placeholder="例如，三道基础计算题"') +
      btn('出题', 'make', 'primary'),
  )
}
function prepare(c) {
  const s = c.sources.find((x) => x.id === $('#paperSelect').value),
    duration = +$('#duration').value,
    count = +$('#count').value
  if (
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 600 ||
    (!s && (!Number.isInteger(count) || count < 1 || count > 40))
  )
    return tip('时长 1–600 分钟，题数 1–40')
  close()
  let items = [],
    blueprint
  return run('正在准备试卷', async () => {
    const topics = c.topics.filter((t) => !t.out)
    if (!topics.length) topics.push(topic(c, '综合练习'))
    if (!blueprint) {
      if (s) {
        const images = []
        for (let i = 0; i < s.parts.length; i++)
          if (s.parts[i].text.length < 30) {
            let file = await pageImage(s, i)
            if (file) images.push(file)
          }
        blueprint = await structured(
          S.config,
          '根据本卷结构、难度和题号，逐题提取命题蓝图，分值不可猜测。返回 {"total":100,"items":[{"type":"题号、题型、难度、考查条件","max":10,"topic":"匹配的考点名"}]}。考点 ' +
            JSON.stringify(topics.map((t) => t.name)) +
            ' 试卷 ' +
            JSON.stringify(s.parts.map((x) => x.text)).slice(0, 42000),
          images,
          (x) =>
            Array.isArray(x.items) &&
            x.items.length > 0 &&
            x.items.length <= 100 &&
            x.items.every((y) => Number.isFinite(y.max) && y.max > 0 && typeof y.type === 'string') &&
            x.total === x.items.reduce((n, a) => n + a.max, 0),
        )
      } else
        blueprint = {
          total: 100,
          items: Array.from({ length: count }, (_, i) => ({
            topic: topics[i % topics.length].name,
            type: '通用模拟卷第' + (i + 1) + '题',
            max: Math.floor(100 / count) + (i < 100 % count ? 1 : 0),
          })),
        }
    }
    for (let i = items.length; i < blueprint.items.length; i++) {
      const spec = blueprint.items[i],
        t = topics.find((x) => x.name === spec.topic) || topics[i % topics.length]
      busy = '正在复核试卷 ' + (i + 1) + ' / ' + blueprint.items.length
      status()
      let q = await makeQuestion(
        c,
        t,
        spec.type + '，满分必须是 ' + spec.max + ' 分',
        [],
        items.map((a) => a.q.stem),
        true,
      )
      if (q.max !== spec.max) throw Error('试卷分值不一致，请重试')
      items.push({ id: id(), q, t: t.id, images: [], draft: '' })
    }
    c.exam = {
      id: id(),
      title: s ? '模拟考试 · ' + s.name : '通用模拟卷',
      duration,
      total: blueprint.total,
      items,
      index: 0,
    }
    go(3, c)
  })
}
function clock(e) {
  let n = Math.max(0, Math.ceil((e.until - Date.now()) / 1000))
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
function examView(c, e) {
  const summary = `${e.items.length} 题 · ${e.total} 分 · ${e.duration} 分钟`
  if (!e.until)
    return `<section><h1>${E(e.title)}</h1><p>${summary}</p><div class="actions">${btn('开始计时', 'examStart', 'primary')}${btn('放弃本卷', 'examExit')}</div></section>`
  if (e.sealed) {
    const missing = e.items.filter((x) => !valid(x))
    const mistakes = e.items.filter((x) => valid(x) && x.grade.status !== '正确')
    return `<section><div class="head"><h1>${E(e.title)}</h1>${btn('返回练习', 'examExit')}</div>${sub(summary)}<h2>${missing.length ? '待核实 · ' + missing.length + ' 题' : '估分 ' + Number(e.items.reduce((n, a) => n + a.grade.score, 0).toFixed(2)) + ' / ' + e.total}</h2>
  ${missing.length ? btn('继续批改', 'examGrade', 'primary') : ''}${mistakes.length ? sub('优先补救 · ' + [...new Set(mistakes.map((a) => T(c, a.t)?.name))].join('、')) : ''}
  ${join(e.items.map((a, i) => `<hr><h3>第 ${i + 1} 题</h3>${question(a.q)}${sub('我的作答')}${prose(a.draft)}${pics(a.images)}${gradeView(a)}${valid(a) ? solution(a.q) : ''}`))}</section>`
  }
  const a = currentItem(e)
  return `<section><div class="head"><h1>模拟考试</h1><b id="clock">${clock(e)}</b>${btn('交卷', 'seal', 'primary')}</div><div class="tabs">${join(e.items.map((a, i) => btn(i + 1 + (a.draft || a.images.length ? ' ·' : ''), 'jump:' + i, i === e.index ? 'on' : '')))}</div>${sub(a.q.type + ' · ' + a.q.max + ' 分')}${question(a.q)}${editor(a, true)}</section>`
}
function sealNow(c, manual = false) {
  const e = c.exam
  if (!seal(e, Date.now(), manual)) return
  for (const a of e.items) {
    a.at = e.sealed
    a.locked = true
    c.attempts.push(a)
  }
  close()
  render()
  save()
  if (hasKey && navigator.onLine) examGrade(c)
}
function examGrade(c) {
  let e = c.exam
  return run('批改试卷', async () => {
    for (let a of e.items)
      if (!valid(a)) {
        await grade(c, a)
        const r = c.attempts.find((x) => x.id === a.id)
        Object.assign(r, a)
        await save()
        if (C() === c && S.page === 3) render()
      }
  })
}
function wrongRows(c) {
  return join(
    wrong(c).map(
      (
        a,
      ) => `<details><summary>${E(T(c, a.t)?.name)} · ${E(a.grade.error)}</summary>${question(a.q)}${join(c.attempts.filter((x) => fingerprint(x.q) === fingerprint(a.q)).map((x) => prose(x.draft) + pics(x.images) + gradeView(x)))}${solution(a.q)}${refs(c, a.q.refs)}
 <div class="actions">${btn('原题回顾', 'repeat:' + a.id)}${btn('新变式', 'variant:' + a.id)}</div></details>`,
    ),
  )
}
const cats = ['必背公式', '高频题型', '解题模板', '历史错题', '考前速记']
function entries(c, k) {
  const topics = c.topics.filter((t) => !t.out).sort((a, b) => priority(c, b).score - priority(c, a).score)
  if (k === 3)
    return wrong(c).map((a) => ({
      title: T(c, a.t)?.name,
      body: question(a.q) + prose('我的作答\n' + a.draft) + pics(a.images) + gradeView(a) + solution(a.q),
      refs: a.q.refs,
    }))
  let rows = topics
    .map((t) => {
      const lesson = [...c.history, c.session].reverse().find((a) => a?.t === t.id && a.intro)
      const p = priority(c, t),
        m = p.m.miss
      const fields = [
        t.formula,
        [t.type, t.method, p.ev.why].filter(Boolean).join('\n'),
        lesson?.example || t.method,
        '',
        [m?.grade.error, m?.grade.fix, t.formula || t.method || lesson?.intro].filter(Boolean).join('\n'),
      ]
      let text = fields[k] || t.review?.[k]
      return t.review?.[k] || text
        ? { title: t.name, body: prose(t.review?.[k] || text), refs: t.refs.slice(0, 3) }
        : null
    })
    .filter(Boolean)
  return k === 4 ? rows.slice(0, Math.max(1, Math.ceil(D().left / 3))) : rows
}
function review(c) {
  const rows = entries(c, tab)
  return `<section><div class="head"><h1>复习</h1>${picker(c)}</div><div class="tabs">${join(cats.map((x, i) => btn(x, 'tab:' + i, i === tab ? 'on' : '')))}</div>
 <div class="actions">${tab !== 3 ? btn('整理本类', 'organize', '', null, !c.topics.length) : ''}${btn('导出本类', 'export:one', '', 'printer', !rows.length)}${btn('全部导出', 'export:all', '', null, !cats.some((_, k) => entries(c, k).length))}</div>
 ${tab === 3 ? wrongRows(c) : join(rows.map((x, i) => `<details ${i ? '' : 'open'}><summary>${E(x.title)}</summary>${x.body}${refs(c, x.refs)}</details><hr>`))}${!rows.length ? sub('暂无此类内容') : ''}</section>`
}
function organize(c, k) {
  return run('整理复习内容', async () => {
    for (const t of c.topics.filter((t) => !t.out)) {
      const data = context(c, t).map((x) => x.f.text.slice(0, 1800))
      const v = await ask(
        S.config,
        `${c.name} · ${t.name}，整理${cats[k]}。限180字，包含必要条件和易错点，不编造频次。剩余 ${D().left} 分钟。${mastery(c, t).miss?.grade.error || ''} 材料 ${JSON.stringify(data)}`,
      )
      ;(t.review ??= {})[k] = v
      if (k === 0) t.formula = v
      if (k === 2) t.method = v
      if (C() === c && S.page === 4) render()
    }
  })
}
async function printReview(c, mode, test = false) {
  const paper = $('#paper'),
    seen = new Set()
  let html = '<h1>' + E(c.name) + '</h1>'
  for (const k of mode === 'all' ? [0, 1, 2, 3, 4] : [tab]) {
    const rows = entries(c, k)
    if (!rows.length) continue
    html += '<h2>' + cats[k] + '</h2>'
    for (const r of rows) {
      html += '<h3>' + E(r.title) + '</h3>' + r.body
      for (const ref of r.refs || []) {
        html += sub(refName(c, ref))
        const s = c.sources.find((s) => s.id === ref.s),
          f = s?.parts[ref.i]
        if (f && !seen.has(f)) {
          seen.add(f)
          if (f.pics?.length) html += pics(f.pics)
          else if (f.image || (f.page && (!f.text || /电路|如图/.test(f.text))))
            html += pics([await pageImage(s, ref.i)])
        }
      }
    }
  }
  paper.innerHTML = html
  math(paper)
  await Promise.all(
    all('#paper img').map(async (el) => {
      el.loading = 'eager'
      await fill(el)
      await el.decode()
    }),
  )
  paper.style.cssText = 'display:block!important;position:fixed;left:-3000px;width:174mm;font-size:11pt'
  await document.fonts.ready
  for (const el of all('#paper .katex'))
    if (el.getBoundingClientRect().width > paper.clientWidth || el.scrollWidth > paper.clientWidth)
      el.style.fontSize =
        paper.clientWidth / Math.max(el.scrollWidth, el.getBoundingClientRect().width) + 'em'
  paper.style.cssText = ''
  const done = await call(test ? 'testpdf' : 'print')
  paper.replaceChildren()
  if (done) tip('已导出 A4 PDF')
}

async function dispatch(key) {
  const [act, k, j] = key.split(':'),
    c = C(),
    a = c?.session,
    s = c?.sources.find((x) => x.id === k),
    t = c && T(c, k),
    e = c?.exam
  const attempt = c?.attempts.find((x) => x.id === k)
  if (activeExam() && !['jump', 'seal', 'attach', 'detach', 'slim', 'close', 'go'].includes(act)) return
  switch (act) {
    case 'go':
      return go(+k)
    case 'close':
      return close()
    case 'slim':
      scrollSave()
      S.slim = !S.slim
      render()
      return save()
    case 'settings':
      return settings()
    case 'connect':
      return connect()
    case 'register': {
      const combo = $('#hot').value
      if (!(await call('hot', combo))) return tip('组合已占用，原快捷键保留')
      S.config.hot = combo
      save()
      return tip('已应用')
    }
    case 'backup':
    case 'restore':
      if (busy || importCount) return tip('请等当前处理结束')
      if (act === 'restore' && !confirm('将覆盖当前课程、资料与作答，恢复前会自动备份现状。继续？')) return
      await queue
      await parsing
      await save()
      try {
        panel.inert = true
        if (await call(act)) {
          if (act === 'restore') {
            clearTimeout(saveTimer)
            return call('reload')
          }
          tip('已备份')
        }
      } finally {
        panel.inert = false
      }
      return
    case 'add':
      return courseForm()
    case 'edit':
      return courseForm(c)
    case 'delete':
      if (
        confirm(
          `删除「${c.name}」及 ${c.sources.length} 份资料索引、${c.attempts.length} 次作答和全部对话？原始文件不受影响。`,
        )
      ) {
        S.courses = S.courses.filter((x) => x !== c)
        close()
        go(0, S.courses[0])
      }
      return
    case 'saveCourse':
      saveCourse()
      if (!panel.open && pendingSnap) {
        let file = pendingSnap
        pendingSnap = null
        await snapshot('收藏', await call('read', file))
      }
      return
    case 'files':
      return chooseFiles(receive)
    case 'text': {
      if (!$('#pasteText')) {
        let el = document.createElement('textarea')
        el.id = 'pasteText'
        el.placeholder = '粘贴文字后点击保存片段'
        const box = panel.open ? panel : document.querySelector('section .drop')
        box.append(el)
        el.insertAdjacentHTML('afterend', btn('保存片段', 'text', 'link'))
        el.focus()
        return
      }
      const x = $('#pasteText')
      if (x.value.trim()) receive([new File([x.value], '文字片段 ' + Date.now() + '.txt')])
      x.nextElementSibling.remove()
      x.remove()
      return
    }
    case 'detail':
      return detail(k)
    case 'search':
      $('#results').innerHTML = refs(c, search(c, $('#query').value, 25)) || sub('未找到相关片段')
      return
    case 'ref':
      return viewSource(k, j)
    case 'parse':
      return parseQueue(c, s)
    case 'role':
      return show(
        'role',
        '资料用途',
        `<select id="role">${options(
          roles.map((r) => [r, r]),
          s.role,
        )}</select>` +
          input('examName', '同场试卷与答案用相同名称', s.exam || s.name) +
          btn('保存', 'saveRole:' + k, 'primary'),
      )
    case 'saveRole':
      s.role = $('#role').value
      s.explicitRole = true
      s.exam = $('#examName').value.trim() || s.name
      s.analyzed = false
      s.cursor = 0
      close()
      refresh(c)
      return
    case 'remove':
      if (confirm('移除此资料的索引？历史作答和原文件会保留。')) {
        c.sources = c.sources.filter((x) => x !== s)
        for (const x of c.topics)
          if (!x.manual && !evidence(c, x).refs.length) {
            x.out = true
            x.removed = true
          }
        refresh(c)
      }
      return
    case 'history':
      return show(
        'history',
        '学习记录',
        join(
          [...c.history]
            .reverse()
            .map((h) =>
              row(
                E(T(c, h.t)?.name) +
                  ' · ' +
                  E(h.q?.type || h.action || '讲解') +
                  sub(h.finished ? '已结束' : h.draft ? '含草稿' : '已保存'),
                btn('打开', 'resume:' + h.id),
              ),
            ),
        ),
        true,
      )
    case 'resume': {
      const index = c.history.findIndex((h) => h.id === k)
      if (index < 0) return
      const h = c.history.splice(index, 1)[0]
      if (a) c.history.push(a)
      c.session = h
      close()
      return go(2, c)
    }
    case 'topic':
      return show('topic', '补充考点', input('topic', '名称') + btn('添加', 'addTopic', 'primary'))
    case 'addTopic':
      if ($('#topic').value.trim()) {
        topic(c, $('#topic').value.trim())
        close()
        refresh(c)
      }
      return
    case 'range':
      t.out = !t.out
      t.manual = true
      return refresh(c)
    case 'analyze':
      return analyze(c)
    case 'clarify':
      if ($('#clarification').value.trim()) {
        s.parts[j].text += '\n用户确认：' + $('#clarification').value
        close()
        return analyze(c)
      }
      return
    case 'learn':
      return learn(c, t)
    case 'general':
      return general(c)
    case 'begin': {
      let scope = $('#scope').value.trim()
      if (!scope) return
      close()
      return learn(c, topic(c, scope))
    }
    case 'startCourse':
      D().prefer = c.id
      D().exclude = D().exclude.filter((k) => k !== c.id)
      if (!c.topics.length) {
        if (c.sources.length) {
          detail(c.id)
          return analyze(c)
        }
        return general(c)
      }
      return start()
    case 'start':
      return start()
    case 'extend':
      return budget(15)
    case 'finish':
      S.summary = a ? '已学 ' + T(c, a.t).name + ' · 下次继续当前步骤' : '已保留进度'
      return go(0)
    case 'cancel':
      return cancel()
    case 'retry':
      return retry?.fn()
    case 'dismiss':
      retry = null
      return status()
    case 'explain':
      return explain(c, T(c, a.t), a, a.phase)
    case 'next':
      if (!busy) return advance(c, a)
      return tip('请等待生成结束')
    case 'toggleChat':
      scrollSave()
      S.chat = !S.chat
      render()
      return
    case 'skip':
      return change({ op: 'skip' }, c, a)
    case 'submit':
      return submit(c, a)
    case 'regrade':
      return submit(c, a, true)
    case 'reveal':
      a.reveal = Date.now()
      a.q.seenAnswer = a.reveal
      return redraw(c, a)
    case 'amend':
      a.phase = 'question'
      a.attempt = null
      a.help = Date.now()
      return redraw(c, a)
    case 'scratch': {
      const item = scratch
      item.draft = $('#scratch').value
      if (!item.draft.trim()) return tip('请先作答')
      const el = $('#snapResult')
      return run('复核作答', async () => {
        await grade(null, item)
        el.innerHTML = question(item.q) + prose(item.draft) + gradeView(item) + solution(item.q)
        polish(el)
      })
    }
    case 'capture':
      return call('capture')
    case 'attach':
      return chooseFiles((f) => attach(f, k), true)
    case 'detach':
      if (!activeExam() && a.attempt && k === 'images') return
      ;(activeExam() ? currentItem(e) : a)[k].splice(+j, 1)
      scrollSave()
      render()
      return save()
    case 'send':
      return send(c, a)
    case 'practice':
      return launch(c, +k)
    case 'make': {
      let text = $('#wish').value.trim() || '基础题',
        target = T(c, $('#target').value) || topic(c, text)
      close()
      return practiceRequest(c, target, text)
    }
    case 'original': {
      const { s, f, i, q } = originals(c)[+k]
      const topicRef =
        c.topics.find((x) => !x.out && x.refs.some((r) => r.s === s.id && r.i === i)) || topic(c, '资料原题')
      return run('复核原题', async () => {
        const task = await makeQuestion(
          c,
          topicRef,
          '保留原题，不允许改编，原题为 ' + q.stem,
          [],
          [],
          false,
          [{ s, f, r: { s: s.id, i } }],
          q,
        )
        c.bank.push(task)
        if (C() === c && S.page === 3) openQuestion(c, topicRef, task)
      })
    }
    case 'cached': {
      let q = c.bank.find((x) => x.id === k)
      return openQuestion(c, T(c, q.t), q)
    }
    case 'repeat':
      close()
      return openQuestion(c, T(c, attempt.t), attempt.q, 1, '', true)
    case 'variant':
      close()
      return generate(c, T(c, attempt.t), '换条件重练 ' + attempt.q.stem)
    case 'prepare':
      return prepare(c)
    case 'examStart':
      if (busy) return tip('请先停止正在进行的请求')
      if (!e.until) {
        e.until = Date.now() + e.duration * 60000
        close()
        retry = null
        render()
        await save()
      }
      return
    case 'examExit':
      if (e.sealed && !c.exams.some((r) => r.id === e.id)) c.exams.unshift(e)
      c.exam = null
      return go(3)
    case 'examHistory':
      c.exam = c.exams.find((x) => x.id === k)
      return go(3)
    case 'jump':
      if (!e.sealed && e.until > Date.now()) {
        e.index = +k
        render()
        save()
      }
      return
    case 'seal':
      if (confirm('提前交卷？交卷后不能修改。')) sealNow(c, true)
      return
    case 'examGrade':
      return examGrade(c)
    case 'tab':
      tab = +k
      return render()
    case 'organize':
      return organize(c, tab)
    case 'export':
      return printReview(c, k)
  }
}
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]')
  if (b && !b.disabled) dispatch(b.dataset.act).catch((e) => tip(e.message))
  if (ev.target.matches('img[data-file]') && !panel.open) {
    const file = ev.target.dataset.file
    show('zoom', '原图', pics([file]) + (S.page === 2 ? sub('拖动框选局部，加入追问。') : ''), true)
    if (S.page === 2) cropQuestion(panel.querySelector('img'))
  }
})
function cropQuestion(img) {
  const a = C().session
  img.style.cssText =
    'display:block;width:auto;max-height:65vh;margin-inline:auto;cursor:crosshair;touch-action:none'
  img.ondragstart = (e) => e.preventDefault()
  img.onpointerdown = (e) => {
    const b = img.getBoundingClientRect(),
      box = document.createElement('div')
    box.style.cssText = 'position:fixed;border:2px solid #007aff;pointer-events:none;background:#007aff22'
    img.setPointerCapture(e.pointerId)
    panel.append(box)
    let x = e.clientX,
      y = e.clientY
    img.onpointermove = (ev) => {
      x = Math.min(b.right, Math.max(b.left, ev.clientX))
      y = Math.min(b.bottom, Math.max(b.top, ev.clientY))
      Object.assign(box.style, {
        left: Math.min(x, e.clientX) + 'px',
        top: Math.min(y, e.clientY) + 'px',
        width: Math.abs(x - e.clientX) + 'px',
        height: Math.abs(y - e.clientY) + 'px',
      })
    }
    img.onpointerup = async () => {
      const r = box.getBoundingClientRect()
      box.remove()
      img.onpointermove = null
      if (r.width < 6 || r.height < 6) return
      let canvas = document.createElement('canvas'),
        u = img.naturalWidth / b.width,
        v = img.naturalHeight / b.height
      canvas.width = r.width * u
      canvas.height = r.height * v
      canvas
        .getContext('2d')
        .drawImage(
          img,
          (r.left - b.left) * u,
          (r.top - b.top) * v,
          canvas.width,
          canvas.height,
          0,
          0,
          canvas.width,
          canvas.height,
        )
      a.attachments.push(await store(canvas.toDataURL(), 'png'))
      close()
      scrollSave()
      S.chat = true
      render()
      save()
      $('#chat')?.focus()
    }
  }
}
document.addEventListener('input', (ev) => {
  let el = ev.target,
    c = C(),
    a = c?.session
  if (el.id === 'chat') {
    a.chat = el.value
    later()
  }
  if (el.id === 'answer') {
    if (activeExam() && Date.now() >= c.exam.until) return sealNow(c)
    const item = activeExam() ? currentItem(c.exam) : a
    if (item.attempt) {
      el.value = item.draft
      return
    }
    item.draft = el.value
    $('#preview').textContent = /[$\\]/.test(el.value) ? el.value : ''
    math($('#preview'))
    later()
  }
})
document.addEventListener('change', (ev) => {
  let el = ev.target
  if (el.id === 'course')
    go(
      S.page,
      S.courses.find((x) => x.id === el.value),
    )
  if (el.id === 'budget') {
    const n = minutes(el.value)
    if (n == null || n > 1440) {
      el.value = Math.ceil(D().left)
      tip('请输入 0 到 1440 分钟')
    } else {
      S.minutes = n
      D().left = n
      plan(S)
      save()
      setTimeout(() => {
        if (S.page === 0 && el.isConnected) render()
      }, 200)
    }
  }
  if (el.id === 'theme') {
    S.config.theme = +el.value
    theme()
    save()
  }
  if (el.id === 'paperSelect')
    $('#duration').value = C().sources.find((x) => x.id === el.value)?.duration || 90
})
let composing = false
document.addEventListener('compositionstart', () => (composing = true))
document.addEventListener('compositionend', () => (composing = false))
document.addEventListener('keydown', (ev) => {
  if (composing || ev.isComposing || ev.keyCode === 229) return
  if (ev.target.id === 'hot') {
    ev.preventDefault()
    if ((ev.ctrlKey || ev.altKey || ev.shiftKey) && /^[A-Za-z]$/.test(ev.key))
      ev.target.value = [
        ev.ctrlKey ? 'Ctrl' : '',
        ev.altKey ? 'Alt' : '',
        ev.shiftKey ? 'Shift' : '',
        ev.key.toUpperCase(),
      ]
        .filter(Boolean)
        .join('+')
  }
  if (ev.key === 'Enter' && !ev.shiftKey) {
    if (ev.target.id === 'chat') {
      ev.preventDefault()
      dispatch('send')
    }
    if (ev.target.id === 'budget') ev.target.blur()
    if (ev.target.id === 'query') dispatch('search')
  }
})
document.addEventListener('paste', (ev) => {
  const files = [...ev.clipboardData.files]
  if (files.length) {
    ev.preventDefault()
    if (ev.target.id === 'chat') attach(files, 'attachments')
    else receive(files)
  } else if (
    !ev.target.matches('input,textarea') &&
    ((S.page === 1 && S.detail) || ['add', 'edit'].includes(modal))
  ) {
    let text = ev.clipboardData.getData('text/plain')
    if (text.trim()) receive([new File([text], '文字片段 ' + Date.now() + '.txt')])
  }
})
document.ondragover = (ev) => ev.preventDefault()
document.ondrop = (ev) => {
  ev.preventDefault()
  receive([...ev.dataTransfer.files])
}
document.onpointerdown = (ev) => {
  if (ev.target.id !== 'divider') return
  document.onpointermove = (e) => {
    let b = $('.study').getBoundingClientRect()
    S.width = Math.min(55, Math.max(25, ((b.right - e.clientX) / b.width) * 100))
    app.style.setProperty('--chat', S.width + '%')
  }
  document.onpointerup = () => {
    document.onpointermove = null
    later()
  }
}
document.onmouseup = () => {
  let sel = getSelection()
  if (!sel.isCollapsed && $('.lesson')?.contains(sel.anchorNode)) {
    picked = sel.toString().slice(0, 1800)
    if ($('#picked')) $('#picked').textContent = picked.slice(0, 85)
  }
}
narrow.onchange = () => {
  scrollSave()
  S.chat = !narrow.matches
  render()
}
for (let ev of ['keydown', 'pointerdown', 'wheel', 'pointermove'])
  document.addEventListener(ev, () => (activity = Date.now()), { passive: true })
function tick() {
  let now = Date.now(),
    delta = now - last
  last = now
  const c = activeExam()
  if (c) {
    if (now >= c.exam.until) sealNow(c)
    else if ($('#clock')) $('#clock').textContent = clock(c.exam)
    return
  }
  if (S.today?.date !== day()) {
    daily(S)
    render()
    save()
  }
  if (
    S.page !== 2 ||
    !C()?.session ||
    !document.hasFocus() ||
    document.hidden ||
    now - activity > 90000 ||
    delta > 3000 ||
    !D().left
  )
    return
  const d = D()
  d.left = Math.max(0, d.left - delta / 60000)
  d.spent += delta
  C().session.ms = (C().session.ms || 0) + delta
  if (!d.left) {
    scrollSave()
    render()
    save()
  } else if (d.spent % 10000 < delta) {
    scrollSave()
    later()
  }
}
window.addEventListener('native', async ({ detail: d }) => {
  if (d.eventName === 'close') {
    scrollSave()
    cancel()
    await queue
    await save()
    await call('exit')
  }
  if (d.eventName === 'snip') snapshot(d.action, d.bits)
})
async function init() {
  const data = await call('load')
  S = data.state ? JSON.parse(data.state) : empty()
  hasKey = data.hasKey
  if (!S.courses.length) S.page = 0
  for (const c of S.courses) {
    for (const e of [...c.exams, c.exam].filter(Boolean)) {
      if (e.sealed) e.items = e.items.map((a) => c.attempts.find((r) => r.id === a.id) || a)
    }
    if (c.exam?.sealed) c.exam = c.exams.find((x) => x.id === c.exam.id) || c.exam
  }
  app.style.setProperty('--chat', (S.width || 35) + '%')
  if (narrow.matches) S.chat = false
  daily(S)
  render()
  started = await call('ready')
  if (!(await call('hot', S.config.hot))) {
    const old = S.config.hot
    let fallback = ''
    for (const candidate of ['Ctrl+Alt+Q', 'Ctrl+Shift+Q'])
      if (await call('hot', candidate)) {
        fallback = candidate
        break
      }
    if (fallback) {
      S.config.hot = fallback
      await save()
    }
    tip(old + ' 已被占用，' + (fallback ? '已改用 ' + fallback : '请更换组合'), '快捷键设置', () => {
      settings()
      $('#hot').focus()
    })
  }
  for (const c of S.courses) for (const s of c.sources) if (s.status === '分析中') parseQueue(c, s)
  tick()
  setInterval(tick, 1000)
}
init().catch((e) => {
  app.textContent = '启动失败，请检查本地数据。' + e.message
})

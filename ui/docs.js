import { call, store, base64, read } from './bridge.js'
import { id, examName, normalize } from './rules.js'
const children = (n, k) => Array.from(n.getElementsByTagNameNS('*', k))
const role = (name) =>
  /范围|重点|提纲/.test(name)
    ? '考试范围'
    : /试卷|真题|期末|答案|试题/.test(name)
      ? '试卷'
      : /作业|习题/.test(name)
        ? '作业'
        : /ppt|课件/i.test(name)
          ? '课件'
          : '教材'
export async function source(file) {
  let ext = file.name.split('.').at(-1).toLowerCase()
  if (!/^(docx?|pptx?|pdf|jpg|jpeg|png|webp|txt)$/.test(ext)) throw Error('请使用 PDF、Office、文字或图片')
  const path = await store(await base64(file), ext)
  return {
    id: id(),
    name: file.name,
    file: path,
    hash: path.split('.')[0],
    role: role(file.name),
    exam: examName(file.name),
    parts: [],
    status: '分析中',
    version: 1,
  }
}
let cached
async function pdf(file) {
  if (cached?.file === file) return cached.doc
  const lib = await import('./vendor/pdf.js')
  lib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.js'
  const data = Uint8Array.fromBase64(await call('read', file))
  const doc = await lib.getDocument({
    data,
    isEvalSupported: false,
    cMapUrl: './vendor/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: './vendor/standard_fonts/',
    useSystemFonts: true,
  }).promise
  cached = { file, doc }
  return doc
}
export async function pageImage(s, i) {
  let f = s.parts[i]
  if (!f) return null
  if (f.image) return f.image
  if (f.page) {
    const doc = await pdf(s.pdf || s.file),
      page = await doc.getPage(f.page)
    let v = page.getViewport({ scale: 1 })
    v = page.getViewport({ scale: Math.min(2, 1900 / Math.max(v.width, v.height)) })
    let canvas = document.createElement('canvas')
    canvas.width = v.width
    canvas.height = v.height
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise
    f.image = await store(canvas.toDataURL('image/jpeg', 0.91), 'jpg')
    page.cleanup()
    return f.image
  }
  return f.pics?.[0]
}
async function parsePDF(s) {
  const doc = await pdf(s.pdf || s.file)
  for (let i = 1; i <= doc.numPages; i++) {
    const part = {
      loc: s.file.endsWith('pptx') || s.file.endsWith('ppt') ? '幻灯片 ' + i : '第 ' + i + ' 页',
      page: i,
      text: '',
    }
    s.parts.push(part)
    try {
      let page = await doc.getPage(i)
      part.text = (await page.getTextContent()).items
        .map((x) => x.str + (x.hasEOL ? '\n' : ' '))
        .join('')
        .trim()
      page.cleanup()
    } catch {
      s.warn = '部分页面需查看页图'
    }
  }
}
async function office(s) {
  const zip = await JSZip.loadAsync(await call('read', s.file), { base64: true })
  const xml = async (key) =>
    new DOMParser().parseFromString(await zip.file(key).async('string'), 'application/xml')
  const slides = s.file.endsWith('pptx')
  let files = slides
    ? Object.keys(zip.files)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    : ['word/document.xml']
  let title = ''
  for (const key of files) {
    const doc = await xml(key),
      rels = key.replace(/([^/]+)$/, '_rels/$1.rels')
    const links = zip.file(rels) ? children(await xml(rels), 'Relationship') : []
    const groups = slides ? [doc] : children(doc, 'p')
    for (const g of groups) {
      const text = children(g, 't')
        .map((x) => x.textContent)
        .join(slides ? ' ' : '')
        .trim()
      const style = children(g, 'pStyle')[0]?.getAttribute('w:val') || ''
      if (/^Heading|^标题|^[1-6]$/i.test(style)) title = text.slice(0, 48)
      const pics = []
      for (const b of children(g, 'blip')) {
        const rel = links.find((r) => r.getAttribute('Id') === b.getAttribute('r:embed'))
        if (!rel || rel.getAttribute('TargetMode') === 'External') continue
        const path = new URL(rel.getAttribute('Target'), 'https://local/' + key).pathname.slice(1)
        if (zip.file(path) && /\.(png|jpe?g|webp)$/i.test(path))
          pics.push(await store(await zip.file(path).async('base64'), path.split('.').at(-1).toLowerCase()))
        else s.warn = '部分图形请另存 PDF 核对'
      }
      if (text || pics.length || slides)
        s.parts.push({
          loc: slides
            ? '幻灯片 ' + (s.parts.length + 1)
            : [title, '段落 ' + (groups.indexOf(g) + 1)].filter(Boolean).join(' · '),
          text,
          pics,
        })
    }
  }
}
export async function parse(s) {
  s.parts = []
  s.warn = ''
  s.status = '分析中'
  try {
    const ext = s.file.split('.').at(-1)
    if (ext === 'txt') {
      let text = new TextDecoder().decode(Uint8Array.fromBase64(await call('read', s.file)))
      s.parts = text
        .split(/\r?\n/)
        .filter((x) => x.trim())
        .map((text, i) => ({ loc: '段落 ' + (i + 1), text }))
    } else if (ext === 'docx') await office(s)
    else if (ext === 'pdf') await parsePDF(s)
    else if (/^(doc|pptx?)$/.test(ext)) {
      try {
        s.pdf = await call('convert', s.file)
        await parsePDF(s)
      } catch {
        if (ext !== 'pptx') throw Error('转换失败，请另存为 PDF')
        s.parts = []
        s.warn = '按幻灯片提取，复杂布局请另存 PDF'
        await office(s)
      }
    } else {
      let img = new Image()
      img.src = await read(s.file)
      await img.decode()
      s.parts = [{ text: '', image: s.file, loc: '原图' }]
    }
    if (!s.parts.length) throw Error('未读到内容，请检查文件')
    s.status = s.warn ? '部分可用' : '可用'
    if (s.role === '教材') s.role = role(s.name + ' ' + s.parts[0].text.slice(0, 100))
  } catch (e) {
    s.status = s.parts.length ? '部分可用' : '失败'
    s.warn = /请/.test(e.message) ? e.message : '无法读取，请检查格式、密码或另存 PDF'
  }
}
export function mergeTopics(c, s, batch, result) {
  for (let x of result.topics) {
    let t = c.topics.find((t) => normalize(t.name) === normalize(x.name))
    if (!t) {
      t = {
        id: id(),
        name: x.name,
        refs: [],
        deps: [],
        type: x.type,
        formula: x.formula,
        method: x.method,
        hard: x.hard === true,
      }
      c.topics.push(t)
    }
    if (t.removed && !t.manual) {
      delete t.removed
      t.out = false
    }
    if (s.role === '考试范围') t.focus = true
    for (const item of x.refs) {
      let i = batch[item.index]
      if (i == null || !s.parts[i] || t.refs.some((r) => r.s === s.id && r.i === i)) continue
      let points =
        s.role === '试卷' &&
        item.points > 0 &&
        Number.isFinite(item.points) &&
        item.points <= 1000 &&
        s.parts[i].text.replace(/\s/g, '').includes(item.points + '分')
          ? item.points
          : null
      if (
        points &&
        result.topics.filter((y) =>
          y.refs.some((r) => r.index === item.index && r.points === points && r.number === item.number),
        ).length > 1
      )
        points = null
      t.refs.push({
        s: s.id,
        i,
        points,
        number: typeof item.number === 'string' && s.parts[i].text.includes(item.number) ? item.number : '',
      })
    }
  }
  for (const x of result.topics) {
    let t = c.topics.find((y) => normalize(y.name) === normalize(x.name))
    for (const name of x.requires || []) {
      const dep = c.topics.find((y) => y.name === name)
      function reaches(a) {
        return a === t || a.deps.some((k) => reaches(c.topics.find((y) => y.id === k)))
      }
      if (dep && !reaches(dep) && !t.deps.includes(dep.id)) t.deps.push(dep.id)
    }
  }
}

export const id = () => crypto.randomUUID()
export const day = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const days = (date) => Math.round((Date.parse(date) - Date.parse(day())) / 86400000)
export function minutes(s) {
  const digit = (x) => '零一二三四五六七八九'.indexOf(x === '两' ? '二' : x)
  s = String(s)
    .replace(/\s/g, '')
    .replace(/([一二两三四五六七八九]?)十([一二两三四五六七八九]?)/g, (_, a, b) =>
      String((a ? digit(a) : 1) * 10 + digit(b)),
    )
    .replace(/[一二两三四五六七八九]/g, digit)
    .replace(/^半小时$/, '30分钟')
  let m = s.match(/(?:(\d+(?:\.\d+)?)(?:小时|h)(半)?)?(\d+)?(?:分钟|分|min)?/i)
  return !m[0] || m[0] !== s ? null : Math.round(60 * (m[1] || 0) + (m[2] ? 30 : 0) + Number(m[3] || 0))
}
export const levels = ['未学习', '已理解', '基本掌握', '熟练掌握']
export const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[\s$，。？?]/g, '')
    .replace(/−/g, '-')
export const fingerprint = (q) => normalize(q.stem)
export const independent = (a) => !a.help && !a.reveal && !a.repeat
export const valid = (a) => a.grade && a.grade.status !== '待核实'
export function mastery(c, t) {
  let level = 0,
    last = '',
    lastFp = '',
    gap = false,
    passed = 0,
    seen = new Set(),
    misses = []
  for (const a of c.attempts) {
    if (!valid(a)) {
      if (a.reveal && a.t === t.id) seen.add(fingerprint(a.q))
      continue
    }
    if (a.t !== t.id) {
      if (passed) gap = true
      continue
    }
    const fp = fingerprint(a.q)
    if (seen.has(fp)) continue
    seen.add(fp)
    if (!independent(a)) {
      if (!a.reveal && a.grade.status === '正确' && a.help) level = Math.max(level, 1)
      continue
    }
    if (a.grade.status === '正确') {
      if (level >= 2 || a.q.basic !== false) passed++
      if (a.q.basic !== false) level = Math.max(level, 2)
      if (level >= 2 && passed >= 3 && gap) level = 3
      last = ''
      for (const m of misses) m.count++
    } else {
      const reason = a.grade.kind || a.grade.error
      if (last === reason && fp !== lastFp && level > 1) {
        level--
        passed = level === 2 ? 1 : 0
        gap = false
        last = ''
      } else last = reason
      lastFp = fp
      misses.push({ a, count: 0 })
    }
  }
  return { level, miss: misses.filter((m) => m.count < 2).at(-1)?.a, passed }
}
export function wrong(c) {
  const rows = new Map()
  for (const a of c.attempts) if (valid(a) && a.grade.status !== '正确') rows.set(fingerprint(a.q), a)
  return [...rows.values()].reverse()
}
export function evidence(c, t) {
  const papers = new Set(c.sources.filter((s) => s.role === '试卷' && s.exam).map((s) => s.exam))
  const refs = t.refs.filter((r) => c.sources.some((s) => s.id === r.s && s.parts[r.i]))
  const hits = new Map()
  for (const r of refs) {
    let s = c.sources.find((s) => s.id === r.s)
    if (s.role === '试卷' && s.exam && (!hits.has(s.exam) || r.points)) hits.set(s.exam, r.points)
  }
  const points = [...hits.values()].filter((n) => Number.isFinite(n) && n > 0)
  return {
    refs,
    total: papers.size,
    n: hits.size,
    avg: points.length ? points.reduce((a, b) => a + b) / points.length : null,
    why: hits.size ? `已导入 ${papers.size} 套卷中出现 ${hits.size} 套` : '',
  }
}
export function priority(c, t, goal) {
  const ev = evidence(c, t),
    m = mastery(c, t),
    d = days(c.date)
  const avgs = c.topics
    .filter((x) => !x.out)
    .map((x) => evidence(c, x).avg)
    .filter(Boolean)
  const w =
    ev.avg && avgs.length > 1
      ? Math.min(2, Math.max(0.5, (ev.avg * avgs.length) / avgs.reduce((a, b) => a + b)))
      : ev.n >= 2 || t.focus
        ? 1.5
        : 1
  const last = c.attempts.filter((a) => a.t === t.id && valid(a)).at(-1)?.at || 0
  const score =
    (d <= 1 ? 3 : d <= 3 ? 2 : d <= 7 ? 1.5 : 1) *
    w *
    [1, 0.8, 0.4, 0.15][m.level] *
    (m.miss ? 1.5 : last && last < Date.parse(day() + 'T00:00:00') ? 1.25 : 1) *
    (t.hard ? ((goal ?? c.goal) >= 85 ? 1.15 : 0.65) : 1)
  return { score, last, ev, m }
}
export function daily(s) {
  if (s.today?.date !== day())
    s.today = { date: day(), left: s.minutes ?? 90, exclude: [], done: [], skip: [], spent: 0 }
  return s.today
}
export function plan(s) {
  const d = daily(s),
    list = [],
    out = [],
    visited = new Set()
  let left = Math.max(0, Math.floor(d.left))
  function cost(k) {
    const values = (s.times?.[k] || []).slice(-15).sort((a, b) => a - b)
    return values.length
      ? Math.max(1, Math.round(values[Math.floor(values.length / 2)]))
      : { 辨认: 5, 示范: 8, 练习: 12, 纠错: 5, 复测: 5, 检查: 3 }[k]
  }
  for (const c of s.courses) {
    if ((days(c.date) < 0 && d.tomorrow !== c.id) || d.exclude.includes(c.id)) continue
    for (const t of c.topics) {
      if (t.out || d.done.includes(t.id) || d.skip.includes(t.id)) continue
      const p = priority(c, t, d.goal)
      let steps = p.m.miss
        ? ['纠错', '复测']
        : p.m.level >= 2
          ? ['检查']
          : p.m.level === 1
            ? ['练习']
            : ['辨认', '示范', '练习']
      if (c.session?.t === t.id && !c.session.finished)
        steps =
          {
            intro: ['辨认', '示范', '练习'],
            example: ['示范', '练习'],
            question: ['练习'],
            feedback: ['纠错', '复测'],
          }[c.session.phase] || steps
      const rank = (d.tomorrow === c.id ? 3 : p.score) / steps.reduce((n, k) => n + cost(k), 0)
      list.push({ c, t, steps, rank, ...p })
    }
  }
  list.sort(
    (a, b) =>
      Number(b.c.id === d.prefer) - Number(a.c.id === d.prefer) ||
      b.rank - a.rank ||
      a.c.date.localeCompare(b.c.date) ||
      b.ev.n - a.ev.n ||
      a.last - b.last,
  )
  function add(x) {
    if (!x || visited.has(x.t.id) || !left) return
    visited.add(x.t.id)
    for (const dep of x.t.deps || []) add(list.find((y) => y.t.id === dep && y.m.level < 2))
    for (const kind of x.steps) {
      if (!left) return
      let k = left < cost(kind) ? '检查' : kind,
        n = Math.min(left, cost(k))
      out.push({
        c: x.c.id,
        t: x.t.id,
        k,
        n,
        why: [x.ev.why, x.m.miss?.grade.error].filter(Boolean).join(' · '),
      })
      left -= n
      if (k !== kind) break
    }
  }
  list.forEach(add)
  for (let i = 0; i < out.length - 2; i++)
    if (out[i].k === '纠错' && out[i + 1].k === '复测' && out[i + 2].t !== out[i].t)
      [out[i + 1], out[i + 2]] = [out[i + 2], out[i + 1]]
  d.plan = out
  d.deferred = list.find((x) => !out.some((a) => a.t === x.t.id))?.t.name
  return out
}
export function search(c, query, limit = 5) {
  const tokens = normalize(query).match(/[\u3400-\u9fff]{1,}|[a-z0-9\\^_+=-]+/g) || []
  const keys = new Set(
    tokens.flatMap((x) => (x.length > 2 ? [x, ...Array.from(x.slice(1), (_, i) => x.slice(i, i + 2))] : [x])),
  )
  return c.sources
    .flatMap((s) =>
      s.parts.map((f, i) => {
        let body = normalize(s.name + f.text + f.loc),
          score = 0
        for (let key of keys) if (body.includes(key)) score += key.length
        return { s: s.id, i, score }
      }),
    )
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
export function numeric(s) {
  const v = s
    .trim()
    .replace(/[$\s]/g, '')
    .replace(/−/g, '-')
    .replace(/\\(?:d|t)?frac\{(-?\d+)\}\{(\d+)\}/g, '$1/$2')
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:\/[+-]?\d+\.?\d*)?$/.test(v)) return null
  const [a, b = 1] = v.split('/').map(Number)
  return Number.isFinite(a / b) ? a / b : null
}
export const equal = (a, b) =>
  numeric(a) != null && numeric(b) != null && Math.abs(numeric(a) - numeric(b)) < 1e-9
const str = (x) => typeof x === 'string' && !!x.trim()
export function checkQuestion(q) {
  if (
    !q ||
    !['选择', '填空', '计算', '简答', '证明', '多选', '单选'].some(
      (k) => typeof q.type === 'string' && q.type.includes(k),
    ) ||
    ![q.stem, q.answer, q.steps, q.rubric, q.type].every(str) ||
    !(Number.isFinite(q.max) && q.max > 0 && q.max <= 1000) ||
    q.verified !== true ||
    /参考答案|正确答案|【解析】/.test(q.stem)
  )
    return false
  if (/选择|单选|多选/.test(q.type)) {
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 26 || !q.options.every(str))
      return false
    const labels = q.answer.replace(/[\s,，、]/g, '')
    if (
      !/^[A-Z]+$/.test(labels) ||
      [...labels].some((ch) => ch.charCodeAt(0) - 65 >= q.options.length) ||
      (!q.type.includes('多选') && labels.length !== 1)
    )
      return false
    if (new Set(q.options.map((x) => normalize(x.replace(/^[A-Z][.、]\s*/, '')))).size !== q.options.length)
      return false
  }
  return true
}
export function checkGrade(g, max) {
  return (
    !!g &&
    ['error', 'kind', 'fix'].every((k) => g[k] == null || typeof g[k] === 'string') &&
    ['正确', '部分正确', '错误', '待核实'].includes(g.status) &&
    str(g.reason) &&
    (g.status === '待核实'
      ? g.score == null
      : Number.isFinite(g.score) &&
        g.score >= 0 &&
        g.score <= max &&
        (g.status === '正确' || (str(g.error) && str(g.kind))))
  )
}
export function seal(exam, now = Date.now(), manual = false) {
  if (!exam?.until || exam.sealed || (!manual && now < exam.until)) return false
  exam.sealed = now
  return true
}
export function examName(name) {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/参考答案|答案版?|详解|解析|扫描版?|试题|试卷|真题|空白|原卷|[\s()（）_-]/g, '')
      .toLowerCase() || '同场'
  )
}
export function command(raw, courses) {
  const s = raw.trim(),
    after = s.split('换').at(-1),
    target = courses.find((c) => after.includes(c.name) || after.includes(c.name.slice(0, 2)))
  if (/重算|重新算|批错|重新批/.test(s)) return { op: 'regrade' }
  if (/跳过/.test(s)) return { op: 'skip' }
  if (/不想学|换科|换课/.test(s) || (target && s.includes('换')))
    return { op: 'switch', target, exclude: s.includes('不想学') }
  if (/剩|还有|时间改/.test(s)) {
    let m = s.match(
      /(?:剩下?|还有|时间改为?)\s*((?:[一二两三四五六七八九十\d.]+\s*小时半?)?\s*(?:[一二两三四五六七八九十\d]+\s*分(?:钟)?)?)/,
    )
    const n = minutes(m?.[1] || '')
    if (n != null && n <= 1440)
      return {
        op: 'time',
        n,
        target,
        goal: Number(s.match(/保\s*(\d+)/)?.[1]) || undefined,
        tomorrow: s.includes('明天'),
      }
  }
  if (/出.*题|出.*道|练.*道/.test(s)) return { op: 'practice', text: s }
  return null
}

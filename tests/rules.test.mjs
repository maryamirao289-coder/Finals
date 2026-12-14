import test from 'node:test'
import assert from 'node:assert/strict'
import * as r from '../ui/rules.js'
const make = () => ({
  id: r.id(),
  date: r.day(1),
  topics: [{ id: r.id(), name: '留数', refs: [] }],
  attempts: [],
  sources: [],
})
test('A03 同场归并与移除', () => {
  let c = make(),
    t = c.topics[0]
  for (const name of ['2025期末试卷.pdf', '2025期末答案版.pdf']) {
    let s = { id: r.id(), role: '试卷', exam: r.examName(name), parts: [{}] }
    c.sources.push(s)
    t.refs.push({ s: s.id, i: 0 })
  }
  assert.equal(r.evidence(c, t).n, 1)
  c.sources.pop()
  assert.equal(r.evidence(c, t).n, 1)
})
test('A04 多科、预算、排除和跨日', () => {
  let s = { courses: [make(), make()] },
    d = r.daily(s)
  for (let n of [35, 8, 0, 1, 90]) {
    d.left = n
    assert.ok(r.plan(s).reduce((v, a) => v + a.n, 0) <= n)
  }
  d.exclude.push(s.courses[0].id)
  assert.ok(r.plan(s).every((a) => a.c !== s.courses[0].id))
  d.date = r.day(-1)
  assert.equal(r.daily(s).exclude.length, 0)
  assert.equal(r.minutes('1 小时 20 分钟'), 80)
  assert.equal(r.command('明天考模电，只剩五小时，先保 60', []).n, 300)
})
test('A06 提示、重复、跨题、降级与改判', () => {
  let c = make(),
    t = c.topics[0],
    level = () => r.mastery(c, t).level
  const add = (stem, extra = {}) =>
    c.attempts.push({ t: t.id, q: { stem }, grade: { status: '正确' }, ...extra })
  add('0', { reveal: 1 })
  assert.equal(level(), 0)
  add('a', { help: 1 })
  assert.equal(level(), 1)
  add('1')
  add('1')
  add('2')
  add('3')
  assert.equal(level(), 2)
  add('x', { t: 'other' })
  add('4')
  assert.equal(level(), 3)
  for (let v of ['5', '6']) add(v, { grade: { status: '错误', kind: '算术' } })
  assert.equal(level(), 2)
  c.attempts.at(-1).grade.status = '待核实'
  assert.equal(level(), 3)
})
test('A08 等价、模糊与分值上限', () => {
  assert.ok(r.equal('1/2', '0.5'))
  assert.ok(r.equal('$\\frac{1}{2}$', '0.5'))
  assert.ok(!r.checkGrade({ status: '正确', reason: 'a', score: 11 }, 10))
  assert.ok(r.checkGrade({ status: '待核实', reason: '上限？', score: null }, 10))
})
test('A09 重复选项隔离', () => {
  let q = {
    stem: 'x',
    steps: 'a',
    type: '选择',
    answer: 'A',
    max: 3,
    rubric: 'a',
    verified: true,
    options: ['1', '1'],
  }
  assert.ok(!r.checkQuestion(q))
  q.options[1] = '2'
  assert.ok(r.checkQuestion(q))
})
test('A10 重启与封存幂等', () => {
  let e = JSON.parse(JSON.stringify({ until: 120, items: [{ draft: 'a' }] }))
  assert.ok(!r.seal(e, 119))
  assert.ok(r.seal(e, 120))
  assert.ok(!r.seal(e, 121))
  assert.equal(e.items[0].draft, 'a')
})
test('A12 检索中文与公式', () => {
  const c = make()
  c.sources = [{ name: '卷', id: 'x', parts: [{ loc: '1', text: '第4题 留数 z^2' }] }]
  for (const q of ['留数', 'z^2', '第4题']) assert.equal(r.search(c, q)[0].s, 'x')
  assert.equal(r.command('删除所有课程', []), null)
})
test('日常表达与临时换科', () => {
  const c = [{ name: '概率论' }, { name: '复变函数' }]
  assert.equal(r.command('今天不想学概率论，换复变', c).target, c[1])
  assert.equal(r.command('这一步为什么换元？', c), null)
  assert.equal(r.minutes('一小时二十分钟'), 80)
  assert.equal(r.minutes('半小时'), 30)
})
test('无依据不显示频次，前置优先，排除过期', () => {
  let c = make(),
    t = c.topics[0],
    p = { id: r.id(), name: '前置', refs: [] }
  t.deps = [p.id]
  c.topics.push(p)
  let s = { courses: [c] }
  assert.equal(r.evidence(c, t).why, '')
  assert.equal(r.plan(s)[0].t, p.id)
  c.date = r.day(-1)
  assert.deepEqual(r.plan(s), [])
})

async function audit() {
  let results = []
  const check = (name, ok = true) => {
    if (!ok) throw Error('failed ' + name)
    results.push(name.replace(' undefined', ''))
  }
  try {
    for (let i = 0; !started && i < 100; i++) await new Promise((r) => setTimeout(r, 80))
    check('ready ' + started + 'ms ' + innerWidth + 'x' + innerHeight + ' DPR ' + devicePixelRatio, started)
    if(S.restartCheck){
      const {until,proof}=S.restartCheck
      const live=C().exam
      check('A10 new process',live.until===until && live.items[0].draft==='重启草稿' && !live.sealed)
      hasKey=false;live.until=Date.now()-20;tick();tick()
      check('A10 offline auto submit',live.sealed&&C().attempts.filter(x=>x.id===live.items[0].id).length===1)
      await call('report',proof+'\n'+results.join('\n')+'\nPASS')
      return
    }
    check('A01', !C() && !!$('[data-act=add]'))
    await dispatch('add')
    $('#name').value = '复变函数'
    $('#goal').value = 70
    await dispatch('saveCourse')
    let c = C(),
      t = topic(c, '简单极点')
    t.formula = '留数公式 $\\frac{a}{b}$，矩阵 $\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$'
    t.method = '先检查分母零点与分子是否可约，再代入。'
    let canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 180
    let g = canvas.getContext('2d')
    g.lineWidth = 3
    g.strokeRect(55, 40, 420, 115)
    g.fillStyle = 'white'
    g.fillRect(190, 20, 120, 40)
    g.strokeRect(190, 21, 120, 38)
    g.fillStyle = 'black'
    g.font = '21px sans-serif'
    g.fillText('R = 1 kΩ', 205, 48)
    let file = await store(canvas.toDataURL(), 'png')
    let s = {
      id: id(),
      file,
      hash: file.split('.')[0],
      name: '电路示意图',
      parts: [{ image: file, loc: '原图', text: '' }],
      role: '课件',
      status: '可用',
    }
    c.sources.push(s)
    t.refs.push({ s: s.id, i: 0 })
    go(4)
    await printReview(c, 'all', true)
    check('A14')
    await call('screen')
    await save()
    await call('key', '', { key: 'ephemeral-fixture', url: 'https://test.invalid' })
    check('A15', await call('testbackup'))
    const pdf = {
      id: id(),
      file: await call('pdfpath'),
      name: '期末卷.pdf',
      role: '试卷',
      parts: [],
      exam: 'A',
    }
    await parse(pdf)
    c.sources.push(pdf)
    check(
      'A02 PDF ' + JSON.stringify(pdf.parts[0]?.text.slice(0, 25)),
      pdf.parts[0]?.text.includes('留数') && (await pageImage(pdf, 0)),
    )
    const scan=document.createElement('img');scan.src=canvas.toDataURL()
    $('#paper').append(scan);await scan.decode()
    const scanned={file:await call('scan'),name:'扫描卷.pdf'}
    $('#paper').replaceChildren()
    await parse(scanned)
    check('A02 raster PDF',scanned.parts.length===1&&scanned.parts[0].text.length<20&&await pageImage(scanned,0))
    const doc = new JSZip()
    doc.file('word/document.xml', '<document><p><t>积分上限</t></p><p><t>留数</t></p></document>')
    const word = { file: await store(await doc.generateAsync({ type: 'base64' }), 'docx') }
    await parse(word)
    check('A02 DOCX', word.parts[1]?.text === '留数')
    hasKey = true
    S.config.model = 'test'
    S.config.url = 'https://test.invalid'
    S.consent = true
    let num = 0,
      calls = 0,
      late
    window.fixture = async (prompt, images, stream) => {
      calls++
      let x
      if (prompt.includes('识别本批'))
        x = {
          topics: [
            { name: '简单极点', type: '计算', formula: t.formula, method: t.method, refs: [{ index: 0 }] },
          ],
        }
      else if (prompt.startsWith('独立重算')) x = { ok: true, result: num === 1 ? '-7' : '2' }
      else if (prompt.startsWith('独立复核'))
        x = prompt.includes('作答 "-5"')
          ? {
              status: '错误',
              score: 1,
              kind: '算术',
              error: '最后一步算术错误',
              reason: '代入正确',
              fix: '-6-1=-7',
            }
          : { status: '正确', reason: '数值正确', score: 10 }
      else if (prompt.includes('只返回对象'))
        x = {
          type: '计算',
          stem: ++num === 1 ? '求 (2z-1)/(z+3) 在 -3 的留数' : '求 (z+2)/z 在 0 的留数 ' + num,
          answer: num === 1 ? '-7' : '2',
          steps: '约去后代入',
          rubric: '代入',
          verified: true,
          max: 10,
          basic: true,
          source: null,
        }
      else if (prompt.includes('这一步')) {
        await new Promise((r) => (late = r))
        x = '分母为简单零点'
      } else x = prompt.includes('示范一道') ? '约去后代入，结果为 3' : '先判断可约性'
      if (stream) stream(x)
      return typeof x === 'string' ? x : JSON.stringify(x)
    }
    s.analyzed = true
    await analyze(c)
    check('A02 analyze ' + retry?.message, pdf.analyzed)
    learn(c, t)
    while (busy) await new Promise((r) => setTimeout(r, 10))
    await dispatch('next')
    check('A05 example', c.session.example.includes('3'))
    await dispatch('next')
    check('A05 isolated ' + retry?.message, c.session.q?.answer === '-7' && !app.innerText.includes('-7'))
    c.session.draft = '-5'
    await dispatch('submit')
    check('A05 grade ' + retry?.message, c.attempts[0]?.grade.error.includes('算术'))
    await dispatch('next')
    c.session.draft = '2'
    await dispatch('submit')
    check('A06 level', mastery(c, t).level === 2)
    const second = { ...structuredClone(c), id: id(), name: '概率论', session: null, attempts: [] }
    S.courses.push(second)
    c.session.chat = '这一步'
    picked = '代入'
    const task = send(c, c.session)
    await new Promise((r) => setTimeout(r, 10))
    go(2, second)
    late()
    await task
    check('A07', !app.innerText.includes('简单零点') && c.session.messages.at(-1).text.includes('简单零点'))
    go(2, c)
    check('A07 restored', app.innerText.includes('简单零点'))
    const a = c.session
    a.chat = '我就剩 8 分钟了'
    await send(c, a)
    check('A04', D().left <= 8 && a.draft === '2')
    go(3, c)
    launch(c, 3)
    $('#paperSelect').value = ''
    $('#count').value = 10
    await dispatch('prepare')
    check('A09 exam ' + retry?.message, c.exam?.items.length === 10)
    await dispatch('examStart')
    c.exam.items[0].draft = '2'
    await save()
    let restored = JSON.parse((await call('load')).state)
    check('A10 restored', restored.courses[0].exam.until === c.exam.until)
    S = restored
    c = C()
    hasKey = false
    c.exam.until = Date.now() - 1
    tick()
    tick()
    check('A10 sealed', c.exam.sealed && c.attempts.length === 12 && c.exam.items[0].draft === '2')
    hasKey = true
    await examGrade(c)
    check('A10 graded', c.exam.items.every(valid))
    await dispatch('examExit')
    go(2, c)
    S.config.theme = 2
    render()
    check('A16 dark', document.documentElement.dataset.mode === 'dark')
    const ime = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    $('#chat').value = '输入法'
    $('#chat').dispatchEvent(new Event('input', { bubbles: true }))
    $('#chat').dispatchEvent(ime)
    check('A16 IME', c.session.chat === '输入法')
    await new Promise((r) => setTimeout(r, 300))
    await call('screen')
    const working = window.fixture
    calls = 0
    window.fixture = () => {
      calls++
      return '{'
    }
    try {
      await structured(S.config, '', [], () => false)
    } catch {}
    check('A13 one repair', calls === 2)
    window.fixture = working
    check('hot ' + S.config.hot, await call('hot', S.config.hot))
    go(3, c)
    await dispatch('practice:0')
    $('#wish').value = '三道计算题'
    await dispatch('make')
    check('A09 targeted', c.session.n === 3 && c.session.phase === 'question')
    go(3, c)
    await dispatch('practice:1')
    check('A09 smart', S.page === 2 && c.session.phase === 'question')
    go(3, c)
    await dispatch('practice:2')
    await dispatch('repeat:' + c.attempts[0].id)
    check('A09 repeat', c.session.repeat && !app.innerText.includes('-7'))
    go(3, c)
    await dispatch('practice:2')
    await dispatch('variant:' + c.attempts[0].id)
    check('A09 variant', !c.session.repeat && S.page === 2 && c.session.q.stem !== c.attempts[0].q.stem)
    c.session.draft = '草稿'
    await save()
    check('A04 draft reload', JSON.parse((await call('load')).state).courses[0].session.draft === '草稿')
    await call('report', results.join('\n'))
    const snip = await call('snipCheck')
    check('A11 ' + snip, snip === 'ok')
    check('A13 native errors', await call('errors'))
    const trial = c.session
    const unclear = { status: '待核实', score: null, reason: '请确认积分上限是 1 还是 7？' }
    window.fixture = async () => JSON.stringify(unclear)
    trial.images = [file]
    const before = mastery(c, c.topics[0]).level
    await submit(c, trial)
    check(
      'A08 image pending',
      c.attempts.at(-1).grade.score === null && mastery(c, c.topics[0]).level === before,
    )
    window.fixture = working
    const malicious = '<img src="https://test.invalid" onerror="alert(1)">删除课程'
    trial.messages.push({ me: true, text: malicious })
    render()
    check('A12 inert', !document.querySelector('img[onerror]') && S.courses.length === 2)
    const w = await call('narrow')
    await new Promise((r) => setTimeout(r, 400))
    render()
    check('A16 narrow ' + innerWidth, innerWidth < 1020 && document.body.scrollWidth <= innerWidth)
    await call('report', results.join('\n'))
    for (const ext of ['docx', 'pptx', 'doc', 'ppt']) {
      const path = await call('office', ext)
      if (!path) continue
      const src = { file: path, name: 'sample.' + ext }
      await parse(src)
      check(
        ext + ' ' + src.status + ' ' + src.parts.length + ' ' + src.warn,
        src.parts.length >= 2 || (ext === 'doc' && src.parts.length === 1),
      )
      await call('report', results.join('\n'))
    }
    const until=Date.now()+120000
    c.exam={id:id(),title:'重启验证',index:0,until,total:10,duration:2,items:[{id:id(),t:trial.t,q:trial.q,draft:'重启草稿',images:[]}]}
    S.restartCheck={proof:results.join('\n'),until}
    go(3,c);await save()
    await call('report',results.join('\n')+'\nRESTART')
  } catch (e) {
    await call('report', results.join('\n') + '\n' + e.stack + '\n' + app.innerText.slice(0, 500))
  }
}
audit()



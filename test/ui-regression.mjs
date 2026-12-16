// UI regression: render BoardPage / DetailModal with a minimal hooks harness.
// No DOM or browser required. Catches missing controls, truncated progress,
// clipped-root CSS regressions and UTC date regressions.
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

let failures = 0
const check = (name, cond, extra = '') => {
  if (cond) console.log(`OK  ${name}${extra ? '  ' + extra : ''}`)
  else { failures++; console.error(`FAIL ${name}${extra ? '  ' + extra : ''}`) }
}

// ── minimal React hooks harness ─────────────────────────────────────────────
let hookState = []
let hookIndex = 0
let pendingEffects = []

const React = {
  createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }),
  useState(init) {
    const i = hookIndex++
    if (i >= hookState.length) hookState[i] = typeof init === 'function' ? init() : init
    const set = v => { hookState[i] = typeof v === 'function' ? v(hookState[i]) : v }
    return [hookState[i], set]
  },
  useEffect(fn) { pendingEffects.push(fn) },
  useLayoutEffect(fn) { pendingEffects.push(fn) },
  useMemo(fn) { return fn() },
  useCallback(fn) { return fn },
  useRef(init) {
    const i = hookIndex++
    if (i >= hookState.length) hookState[i] = { current: init }
    return hookState[i]
  },
  useSyncExternalStore(_sub, get) { return get() },
  Fragment: 'Fragment',
}

function renderWith(component, props, hooks) {
  hookState = hooks
  hookIndex = 0
  pendingEffects = []
  const tree = component(props)
  return { tree, effects: pendingEffects, hooks: hookState }
}

function walk(node, fn) {
  if (Array.isArray(node)) { for (const n of node) walk(n, fn); return }
  if (!node || typeof node !== 'object') return
  fn(node)
  if (node.kids) for (const k of node.kids) walk(k, fn)
}

function textOf(node) {
  const out = []
  const visit = n => {
    if (Array.isArray(n)) { n.forEach(visit); return }
    if (n === null || n === undefined || typeof n === 'boolean') return
    if (typeof n === 'string' || typeof n === 'number') { out.push(String(n)); return }
    if (typeof n === 'object' && n.kids) n.kids.forEach(visit)
  }
  visit(node)
  return out.join(' ')
}

const styleEl = { id: '', textContent: '' }
globalThis.window = {
  __ModuleLoader__: {
    load(entry) {
      const plugin = entry.factory(name => {
        if (name === 'react') return React
        throw new Error('unexpected require ' + name)
      })
      globalThis.__testPlugin = plugin
    },
  },
}
globalThis.document = {
  getElementById: () => null,
  createElement: () => styleEl,
  head: { appendChild: () => {} },
  addEventListener: () => {},
  removeEventListener: () => {},
}
new Function(src)()

// ── board fixture ───────────────────────────────────────────────────────────
const boardValue = {
  tasks: [{id:'MS-1',group:'紧急处理',priority:0,reason:'邀请需跟进；建议补邀 1 人',deadline:'已逾期 5 天',due:'2026-12-10',pending:1,reports:0,committed:0,target:2}],
  today: '2026-12-15',
  statuses: ['初审', '外审', '返修', '终审', '录用', '退稿'],
  columns: [
    { status: '初审', manuscripts: [{
      id: 'MS-2', manuscript_id: 'MS-2', title: '今日截止稿件', authors: '王五',
      status: '初审', due: '2026-12-15', journal: '测试期刊', category: '论文',
      tags: ['manuscript'], email_count: 0, reviewer_count: 0, reviewer_overdue: 0,
      reviewer_summary: [],
    }] },
    { status: '外审', manuscripts: [{
      id: 'MS-1', manuscript_id: 'MS-1', title: '测试稿件', authors: '张三',
      status: '外审', due: '2026-12-10', journal: '测试期刊', category: 111,
      tags: ['manuscript', 'urgent'], email_count: 6, reviewer_count: 1, reviewer_overdue: 1,
      reviewer_summary: [{ name: '李教授', status: '邀请中', due_date: '2026-12-01' }],
    }] },
    { status: '返修', manuscripts: [] },
    { status: '终审', manuscripts: [] },
    { status: '录用', manuscripts: [] },
    { status: '退稿', manuscripts: [] },
  ],
  rows: [{
    id: 'MS-2', manuscript_id: 'MS-2', title: '今日截止稿件', authors: '王五',
    status: '初审', due: '2026-12-15', journal: '测试期刊', category: '论文',
    tags: ['manuscript'], email_count: 0, reviewer_count: 0, reviewer_overdue: 0,
    reviewer_summary: [],
  }, {
    id: 'MS-1', manuscript_id: 'MS-1', title: '测试稿件', authors: '张三',
    status: '外审', due: '2026-12-10', journal: '测试期刊', category: 111,
    tags: ['manuscript', 'urgent'], email_count: 6, reviewer_count: 1, reviewer_overdue: 1,
    reviewer_summary: [{ name: '李教授', status: '邀请中', due_date: '2026-12-01' }],
  }],
}

const filler = Array.from({ length: 50 }, (_, i) => `背景内容第 ${i + 1} 行`).join('\n')
const body = `# MS-1 测试稿件\n\n${filler}\n\n## 进度记录\n\n- 2026-12-15 · 第 51 行后的进展\n`
const detailValue = {
  manuscript_id: 'MS-1', title: '测试稿件', authors: '张三', status: '外审', due: '2026-12-10',
  journal: '测试期刊', category: '论文', tags: ['manuscript', 'urgent'],
  reviewers: [], emails: [], body, body_preview: body.split('\n').slice(0, 40).join('\n'),
}

let lastPost = null
globalThis.fetch = async (url, opts) => {
  const u = String(url)
  let value = null
  if (u.endsWith('/board')) value = boardValue
  else if (u.includes('/manuscripts/MS-1')) value = detailValue
  else if (u.endsWith('/settings')) {
    if (opts?.method === 'POST') {
      lastPost = { path: '/settings', body: JSON.parse(opts.body) }
      value = { statuses: lastPost.body.statuses }
    } else {
      value = { statuses: ['初审', '外审', '返修'] }
    }
  } else if (u.endsWith('/delete')) {
    lastPost = { path: '/delete', body: JSON.parse(opts.body) }
    value = { manuscript_id: 'MS-1' }
  } else if (u.endsWith('/mail-rules')) {
    const body=opts?.body ? JSON.parse(opts.body) : {}
    if(body.action) lastPost={path:'/mail-rules',body}
    value=body.action==='preview' ? {preview:true,scanned:1,groups:[{id:'brainsci-1234567',count:1,known:false}],errors:[]} :
      {account:'account3',hours:24,patterns:'*-#######',ai:false,daily:false,time:'09:00',...body}
  } else if (u.endsWith('/email-automation')) {
    const baseTask = {
      id: 'schedule-test-1', title: '审稿工作台 · 邮件整理', status: 'paused', kind: 'daily',
      time: '09:00', timeZone: 'Asia/Shanghai', scheduledAt: '2026-12-16T01:00:00.000Z',
      nextRunLocal: '2026/12/16 09:00',
    }
    if (opts?.method === 'POST') {
      const body = JSON.parse(opts.body)
      lastPost = { path: '/email-automation', body }
      if (body.action === 'run') {
        value = {
          available: true, task: baseTask, time: '09:00', timeZone: 'Asia/Shanghai',
          account: 'account3', root: 'D:/vault', lookbackHours: 24,
          reportDir: 'D:/vault/邮件整理', started: true, sessionId: 'session-test-mail',
        }
      } else {
        const status = body.enabled ? 'active' : 'paused'
        value = {
          available: true,
          task: { ...baseTask, status, time: body.time, timeZone: body.timeZone, nextRunLocal: '2026/12/16 09:30' },
          time: body.time, timeZone: body.timeZone,
          account: 'account3', root: 'D:/vault', lookbackHours: 24,
          reportDir: 'D:/vault/邮件整理',
        }
      }
    } else {
      value = {
        available: true, task: null, time: '09:00', timeZone: 'Asia/Shanghai',
        defaultTime: '09:00', defaultTimeZone: 'Asia/Shanghai',
        account: 'account3', root: 'D:/vault', lookbackHours: 24,
        reportDir: 'D:/vault/邮件整理',
      }
    }
  } else throw new Error('unexpected fetch ' + u)
  return { json: async () => ({ ok: true, value }) }
}
globalThis.confirm = () => true

// ── load plugin and capture BoardPage ───────────────────────────────────────
const plugin = globalThis.__testPlugin
let boardCaptured = null
plugin.apply({
  get: () => ({
    inject(_key, cb) { return cb() },
    register(...args) {
      if (args[0] && args[0].name === 'main') boardCaptured = args[1]
    },
  }),
  effect: () => {},
})
check('captured BoardPage', typeof boardCaptured === 'function')
check('release module id present', src.includes("id: 'dsh-manuscript-desk'"))
if (!boardCaptured) { process.exit(1) }

// ── BoardPage render ────────────────────────────────────────────────────────
let board = renderWith(boardCaptured, {}, [])
for (const fn of board.effects) fn()
await new Promise(r => setTimeout(r, 0))
board = renderWith(boardCaptured, {}, board.hooks)

const boardText = textOf(board.tree)
const boardHooks = [...board.hooks]
const todayBtn = buttonByText(board.tree,'每日待办 · 1')
check('task count uses manuscript count',!!todayBtn)
todayBtn.props.onClick()
const tasksView = renderWith(boardCaptured,{},board.hooks)
let listEl
walk(tasksView.tree,n=>{if(n.type?.name==='WorkList')listEl=n})
const listTree=renderWith(listEl.type,listEl.props,[]).tree
check('daily tasks has five dates', ['每日待办 · 2026-12-15','前天','12/13','昨天','今天','明天','后天','12/17'].every(x=>textOf(listTree).includes(x)))
const cards=[]
walk(listTree,n=>{if(n.props?.className==='msd-task')cards.push(n)})
check('one card retains all reminders and deadline',cards.length===1 && ['建议补邀 1 人','邀请需跟进','已逾期 5 天'].every(t=>textOf(cards[0]).includes(t)))
const mixedTask = {...listEl.props.st.tasks[0],notices:[
  {kind:'action',label:'建议补邀 1 人'},
  {kind:'reminder',label:'周期提醒 · 每天'},
  {kind:'reminder',label:'已逾期 5 天',deadline:true}
]}
const filteredProps = {...listEl.props,st:{...listEl.props.st,tasks:[mixedTask]}}
let filtered = renderWith(listEl.type,filteredProps,[])
for (const label of ['需要操作 1','需要提醒 1','等待他人 0','全部 1']) {
  const button = buttonByText(filtered.tree,label)
  check('daily task filter is available: '+label,!!button)
  button?.props.onClick()
  filtered = renderWith(listEl.type,filteredProps,filtered.hooks)
  const result = textOf(filtered.tree)
  check('daily task filter updates results: '+label,
    buttonByText(filtered.tree,label)?.props['aria-pressed']===true &&
    (label==='等待他人 0' ? result.includes('没有匹配的待办') && !result.includes('建议补邀 1 人')
      : ['建议补邀 1 人','周期提醒 · 每天','已逾期 5 天'].every(text=>result.includes(text))))
}
const futureDate = '2026-12-17'
const legacyTask = {...listEl.props.st.tasks[0],priority:1,group:'需要我操作',
  reason:'周期提醒 · 间隔 2 天；意见已收齐，请准备编辑决定',
  deadline:'剩余 4 天',due:'2026-12-21'}
const legacyProps = {...listEl.props,date:futureDate,
  st:{...listEl.props.st,dailyTasks:{[futureDate]:[legacyTask]}}}
let legacy = renderWith(listEl.type,legacyProps,[])
const reminderFilter = buttonByText(legacy.tree,'需要提醒 1')
reminderFilter?.props.onClick()
legacy = renderWith(listEl.type,legacyProps,legacy.hooks)
const legacyPills = []
walk(legacy.tree,n=>{
  if (n.type==='span' && n.props.className==='msd-task-pill') legacyPills.push([n.props['data-kind'],textOf(n)])
})
check('legacy future task shows recurring reminder and editor action as separate bubbles',
  !!reminderFilter && JSON.stringify(legacyPills)===JSON.stringify([
    ['reminder','周期提醒 · 间隔 2 天'],
    ['action','意见已收齐，请准备编辑决定']
  ]) && textOf(legacy.tree).includes('剩余 4 天'))
const recurringOnly = {...legacyTask,deadline:'',due:''}
const recurringProps = {...legacyProps,st:{...legacyProps.st,dailyTasks:{[futureDate]:[recurringOnly]}}}
check('legacy recurring reminder counts without a due date',
  !!buttonByText(renderWith(listEl.type,recurringProps,[]).tree,'需要提醒 1'))
for (const notices of [undefined,[{kind:'reminder',label:'剩余 4 天',deadline:true}],[]]) {
  const deadlineOnly = {...legacyTask,priority:3,reason:'',notices}
  const deadlineProps = {...legacyProps,st:{...legacyProps.st,dailyTasks:{[futureDate]:[deadlineOnly]}}}
  const deadlineTree = renderWith(listEl.type,deadlineProps,[]).tree
  check('deadline remains visible without counting as a reminder',
    !!buttonByText(deadlineTree,'需要提醒 0') && textOf(deadlineTree).includes('剩余 4 天'))
}
board=renderWith(boardCaptured,{},boardHooks)
check('toolbar keeps new/sync/status/refresh controls',
  ['＋ 新建稿件', '📬 整理邮件', '🔄 同步邮件', '⚙ 状态', '↻ 刷新'].every(t => boardText.includes(t)))
check('quick filters present', ['已逾期', '7天内', '本月', '审稿人逾期'].every(t => boardText.includes(t)))
const css = styleEl.textContent
check('tag and deadline filters share one compact row',
  css.includes('.msd-topfilters{') && css.includes('.msd-tag-filter{') && css.includes('.msd-deadline-filter{'))
check('deadline block uses compact warm styling',
  css.includes('.msd-chip.warm{') && css.includes('.msd-deadline-filter .msd-date-input{') && css.includes('color:#f59e0b'))
check('unused urgency banner removed', !src.includes('UrgencyBanner') && !src.includes('.msd-banner{'))
check('root is width-constrained', css.includes('.msd-root{display:flex;flex-direction:column;height:100%;width:100%;max-width:100%;min-width:0'))
check('board columns stretch to full height', css.includes('align-items:stretch') && /\.msd-col\{[^}]*height:100%/.test(css))
check('columns have drag resize handle', css.includes('.msd-col-resizer{') && src.includes('beginResize') && src.includes('pointermove') && src.includes('resetColWidth'))
check('empty column has centered empty state', css.includes('.msd-col-empty-title{') && boardText.includes('暂无稿件'))
check('card shows richer metadata', css.includes('.msd-card-authors{') && css.includes('.msd-card-rv-ov{'))
check('modal footer has styling', css.includes('.msd-modal-footer{'))
check('no blocking alert() in client', !/\balert\(/.test(src))
check('no UTC date in client', !src.includes('toISOString().slice(0, 10)'))

function cardsOf(tree) {
  const ids = []
  walk(tree, n => {
    if (typeof n.type === 'function' && n.type.name === 'ManuscriptCard') ids.push(n.props.m.manuscript_id)
  })
  return ids.sort()
}
function chipByLabel(tree, label) {
  let found = null
  walk(tree, n => {
    if (n.type === 'span' && typeof n.props?.className === 'string' && n.props.className.includes('msd-chip') && textOf(n).trim().startsWith(label)) found = n
  })
  return found
}
function dateValues(tree) {
  const values = []
  walk(tree, n => { if (n.type === 'input' && n.props?.type === 'date') values.push(n.props.value) })
  return values
}
function buttonByText(tree, label) {
  let found = null
  walk(tree, n => {
    if (n.type === 'button' && textOf(n).trim() === label) found = n
  })
  return found
}
function statusRowByValue(tree, value) {
  let found = null
  walk(tree, n => {
    if (n.type === 'div' && n.props?.className === 'msd-status-row') {
      let match = false
      walk(n, x => { if (x.type === 'input' && x.props?.value === value) match = true })
      if (match) found = n
    }
  })
  return found
}

check('deadline chips carry counts',
  Object.entries({ 已逾期: '1', '7天内': '1', 本月: '2', 审稿人逾期: '1' })
    .every(([label, count]) => textOf(chipByLabel(board.tree, label)).includes(count)))
check('cards rendered before filter', JSON.stringify(cardsOf(board.tree)) === '["MS-1","MS-2"]')

let resizerCount = 0
walk(board.tree, n => { if (n.props?.className === 'msd-col-resizer') resizerCount++ })
check('every column exposes a resize handle', resizerCount === 6)
let richCard = null
walk(board.tree, n => {
  if (typeof n.type === 'function' && n.type.name === 'ManuscriptCard' && n.props.m?.manuscript_id === 'MS-1') richCard = n
})
const richCardText = richCard ? textOf(richCard.type(richCard.props)) : ''
check('card renders authors, venue and reviewer overdue hint',
  richCardText.includes('张三') && richCardText.includes('测试期刊') && richCardText.includes('111') && richCardText.includes('审稿逾期 1'))

chipByLabel(board.tree, '已逾期').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
check('overdue chip filters cards', JSON.stringify(cardsOf(board.tree)) === '["MS-1"]')
check('overdue chip is active', chipByLabel(board.tree, '已逾期')?.props.className.includes('active'))
check('overdue chip sets date range', JSON.stringify(dateValues(board.tree)) === '["","2026-12-14"]')

chipByLabel(board.tree, '× 清除时间').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
check('clear time resets deadline filter',
  cardsOf(board.tree).length === 2 && JSON.stringify(dateValues(board.tree)) === '["",""]'
  && !chipByLabel(board.tree, '已逾期')?.props.className.includes('active'))

chipByLabel(board.tree, '7天内').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
check('7-day chip filters to 7 days incl today', JSON.stringify(cardsOf(board.tree)) === '["MS-2"]')
check('7-day chip is active', chipByLabel(board.tree, '7天内')?.props.className.includes('active'))
check('7-day chip sets date range', JSON.stringify(dateValues(board.tree)) === '["2026-12-15","2026-12-22"]')

chipByLabel(board.tree, '× 清除时间').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
chipByLabel(board.tree, '审稿人逾期').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
check('reviewer-overdue chip filters cards', JSON.stringify(cardsOf(board.tree)) === '["MS-1"]')
check('reviewer-overdue chip is active', chipByLabel(board.tree, '审稿人逾期')?.props.className.includes('active'))
check('reviewer-overdue chip leaves dates clear', JSON.stringify(dateValues(board.tree)) === '["",""]')

// select a card -> DetailModal element appears
let card = null
walk(board.tree, n => { if (typeof n.type === 'function' && n.type.name === 'ManuscriptCard') card = n })
check('card rendered for row', Boolean(card))
card?.props.onSelect('MS-1')
board = renderWith(boardCaptured, {}, board.hooks)
let detailEl = null
walk(board.tree, n => { if (typeof n.type === 'function' && n.type.name === 'DetailModal') detailEl = n })
check('DetailModal opens on card select', Boolean(detailEl))
if (!detailEl) { process.exit(1) }

// ── DetailModal render (loaded) ─────────────────────────────────────────────
let detail = renderWith(detailEl.type, detailEl.props, [])
for (const fn of detail.effects) fn()
await new Promise(r => setTimeout(r, 0))
detail = renderWith(detailEl.type, detailEl.props, detail.hooks)
const detailText = textOf(detail.tree)
check('detail shows all sections', ['概览', '审稿人', '往来邮件', '进度记录'].every(t => detailText.includes(t)))
check('detail has progress composer', detailText.includes('添加记录'))
check('detail shows progress beyond 40 preview lines', detailText.includes('第 51 行后的进展'))
check('detail exposes delete action', Boolean(buttonByText(detail.tree, '删除稿件')))

// ── delete manuscript confirmation ─────────────────────────────────────────
buttonByText(detail.tree, '删除稿件').props.onClick()
detail = renderWith(detailEl.type, detailEl.props, detail.hooks)
let deleteEl = null
walk(detail.tree, n => { if (typeof n.type === 'function' && n.type.name === 'DeleteManuscriptModal') deleteEl = n })
check('delete confirmation opens', Boolean(deleteEl))
if (deleteEl) {
  let confirm = renderWith(deleteEl.type, deleteEl.props, [])
  const confirmText = textOf(confirm.tree)
  check('delete confirmation explains scope', confirmText.includes('Thunderbird') && confirmText.includes('不会被删除'))
  const beforeTyping = buttonByText(confirm.tree, '确认删除')
  check('delete disabled until manuscript id typed', beforeTyping?.props.disabled === true)
  let idInput = null
  walk(confirm.tree, n => {
    if (n.type === 'input' && n.props?.['aria-label'] === '输入稿号确认删除') idInput = n
  })
  idInput.props.onChange({ target: { value: 'MS-1' } })
  confirm = renderWith(deleteEl.type, deleteEl.props, confirm.hooks)
  const afterTyping = buttonByText(confirm.tree, '确认删除')
  check('delete enabled after manuscript id typed', afterTyping?.props.disabled === false)
  await afterTyping.props.onClick()
  check('delete posts manuscript id', lastPost?.path === '/delete' && lastPost.body.manuscript_id === 'MS-1')
}

// ── status deletion migration ───────────────────────────────────────────────
board = renderWith(boardCaptured, {}, board.hooks)
buttonByText(board.tree, '⚙ 状态').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
let statusEl = null
walk(board.tree, n => { if (typeof n.type === 'function' && n.type.name === 'StatusModal') statusEl = n })
check('status modal opens', Boolean(statusEl))
if (statusEl) {
  let status = renderWith(statusEl.type, statusEl.props, [])
  for (const fn of status.effects) fn()
  await new Promise(r => setTimeout(r, 0))
  status = renderWith(statusEl.type, statusEl.props, status.hooks)
  check('status rows show manuscript counts', textOf(status.tree).includes('1 篇'))
  const row = statusRowByValue(status.tree, '外审')
  check('status row found', Boolean(row))
  let removeBtn = null
  walk(row, n => { if (n.type === 'button' && textOf(n).trim() === '✕') removeBtn = n })
  removeBtn.props.onClick()
  status = renderWith(statusEl.type, statusEl.props, status.hooks)
  const statusText = textOf(status.tree)
  check('migration target box appears', statusText.includes('删除状态后的稿件迁移') && statusText.includes('「外审」 1 篇'))
  let targetSelect = null
  walk(status.tree, n => {
    if (n.type === 'select' && n.props?.['aria-label'] === '状态「外审」的迁移目标') targetSelect = n
  })
  check('migration target starts empty', targetSelect?.props.value === '')
  targetSelect.props.onChange({ target: { value: '初审' } })
  status = renderWith(statusEl.type, statusEl.props, status.hooks)
  const saveBtn = buttonByText(status.tree, '保存')
  await saveBtn.props.onClick()
  check('status save sends migration mapping',
    lastPost?.path === '/settings' && JSON.stringify(lastPost.body.migrations) === '[{"from":"外审","to":"初审"}]')
  check('status save removes deleted status', JSON.stringify(lastPost?.body?.statuses) === '["初审","返修"]')
}

// ── email organizer modal ───────────────────────────────────────────────────
board = renderWith(boardCaptured, {}, board.hooks)
buttonByText(board.tree, '📬 整理邮件').props.onClick()
board = renderWith(boardCaptured, {}, board.hooks)
let emailEl = null
walk(board.tree, n => { if (typeof n.type === 'function' && n.type.name === 'EmailOrganizerModal') emailEl = n })
check('email organizer modal opens', Boolean(emailEl))
if (emailEl) {
  let email = renderWith(emailEl.type, emailEl.props, [])
  for (const fn of email.effects) fn()
  await new Promise(r => setTimeout(r, 0))
  email = renderWith(emailEl.type, emailEl.props, email.hooks)
  check('match mode default',buttonByText(email.tree,'预览匹配') && !buttonByText(email.tree,'打开 AI 增强整理'))
  await buttonByText(email.tree,'预览匹配').props.onClick()
  email=renderWith(emailEl.type,emailEl.props,email.hooks)
  check('preview shows candidates',lastPost.body.action==='preview' && textOf(email.tree).includes('brainsci-1234567'))
  let aiToggle
  walk(email.tree,n=>{if(n.type==='input' && n.props.type==='checkbox') aiToggle=n})
  aiToggle.props.onChange({target:{checked:true}})
  email=renderWith(emailEl.type,emailEl.props,email.hooks)
  await buttonByText(email.tree,'保存设置').props.onClick()
  email=renderWith(emailEl.type,emailEl.props,email.hooks)
  hookState=board.hooks
  buttonByText(email.tree,'打开 AI 增强整理').props.onClick()
  board=renderWith(boardCaptured,{},board.hooks)
  walk(board.tree,n=>{if(n.type?.name==='AIOrganizerModal') emailEl=n})
  email=renderWith(emailEl.type,emailEl.props,[])
  for(const fn of email.effects) fn()
  await new Promise(r=>setTimeout(r,0))
  email=renderWith(emailEl.type,emailEl.props,email.hooks)
  const emailText = textOf(email.tree)
  check('email modal shows manual and schedule controls',
    ['立即整理一次', '每天自动整理', '保存定时设置'].every(t => emailText.includes(t)))
  check('email modal explains account and scope',
    emailText.includes('account3') && emailText.includes('最近 24 小时') && emailText.includes('DSH 的自动化任务列表'))
  const runBtn = buttonByText(email.tree, '立即整理一次')
  await runBtn.props.onClick()
  email = renderWith(emailEl.type, emailEl.props, email.hooks)
  check('manual email run posts action',
    lastPost?.path === '/email-automation' && lastPost.body.action === 'run')
  check('manual email run shows session action',
    textOf(email.tree).includes('已启动邮件整理') && Boolean(buttonByText(email.tree, '打开整理会话')))
  let checkbox = null
  let timeInput = null
  walk(email.tree, n => {
    if (n.type === 'input' && n.props?.type === 'checkbox') checkbox = n
    if (n.type === 'input' && n.props?.['aria-label'] === '每天自动整理时间') timeInput = n
  })
  checkbox.props.onChange({ target: { checked: true } })
  timeInput.props.onChange({ target: { value: '09:30' } })
  email = renderWith(emailEl.type, emailEl.props, email.hooks)
  await buttonByText(email.tree, '保存定时设置').props.onClick()
  email = renderWith(emailEl.type, emailEl.props, email.hooks)
  check('email schedule posts daily settings',
    lastPost?.path === '/email-automation' && lastPost.body.action === 'schedule'
    && lastPost.body.enabled === true && lastPost.body.time === '09:30')
  check('email schedule confirms', textOf(email.tree).includes('已开启每日自动整理'))
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exitCode = failures === 0 ? 0 : 1

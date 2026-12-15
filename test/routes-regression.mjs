// HTTP-route regression for status deletion migration and manuscript deletion.
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

const { registerPanelRoutes } = await import(new URL('../routes.js', import.meta.url).href)
const ops = await import(new URL('../ops.js', import.meta.url).href)

const root = mkdtempSync(join(tmpdir(), 'msd-routes-'))
mkdirSync(join(root, 'Manuscripts'), { recursive: true })
writeFileSync(join(root, 'settings.json'), JSON.stringify({ statuses: ['初审', '外审', '返修'] }, null, 2))

function manuscript(id, status) {
  return `---
type: manuscript
manuscript_id: ${id}
title: 测试 ${id}
status: ${status}
due: "2026-12-20"
tags:
  - manuscript
emails: []
---

# ${id}

## 进度记录

- 2026-12-15 · 初始
`
}
writeFileSync(join(root, 'Manuscripts', 'MS-1.md'), manuscript('MS-1', '返修'))
writeFileSync(join(root, 'Manuscripts', 'MS-2.md'), manuscript('MS-2', '外审'))

const routes = new Map()
const ctx = {
  logger: { info() {}, warn() {} },
  tools: { get: () => undefined },
  webServer: {
    register(route) {
      routes.set(route.path, route)
      return () => {}
    },
  },
}

let scheduleCalls = []
const scheduleTasks = new Map()
const schedule = {
  async create(req) {
    scheduleCalls.push({ op: 'create', req })
    const id = 'schedule-test-1'
    const task = {
      id, title: req.title, prompt: req.prompt,
      kind: 'daily', time: req.timing.daily.time + '.000', timeZone: req.timing.daily.time_zone,
      scheduledAt: '2026-12-16T01:30:00.000Z', status: 'active', target: req.target,
      updatedAt: '2026-12-15T06:00:00.000Z',
    }
    scheduleTasks.set(id, task)
    return task
  },
  async view({ id }) {
    return scheduleTasks.get(id) ?? { id, code: 'schedule_not_found' }
  },
  async list() {
    const items = [...scheduleTasks.values()]
    return { items, shown: items.length, total: items.length, limit: 500, offset: 0 }
  },
  async edit(req) {
    scheduleCalls.push({ op: 'edit', req })
    const task = scheduleTasks.get(req.id)
    if (!task) return { id: req.id, code: 'schedule_not_found' }
    const next = { ...task }
    const p = req.patch ?? {}
    if (p.title) next.title = p.title
    if (p.prompt) next.prompt = p.prompt
    if (p.timing) {
      next.kind = p.timing.kind
      next.time = p.timing.daily.time
      next.timeZone = p.timing.daily.time_zone
    }
    if (typeof p.active === 'boolean') next.status = p.active ? 'active' : 'paused'
    if (p.target) next.target = p.target
    next.updatedAt = '2026-12-15T06:01:00.000Z'
    scheduleTasks.set(next.id, next)
    return next
  },
  async run(req) {
    scheduleCalls.push({ op: 'run', req })
    const task = scheduleTasks.get(req.id)
    if (!task) return { id: req.id, code: 'schedule_not_found' }
    const next = {
      ...task,
      lastDelivery: {
        scheduledAt: '2026-12-15T06:02:00.000Z',
        deliveredAt: '2026-12-15T06:02:00.100Z',
        targetSessionId: 'session-test-mail',
      },
    }
    scheduleTasks.set(next.id, next)
    return next
  },
}
let activeSchedule = schedule
registerPanelRoutes(ctx, {
  root, account: 'account3', folderPrefix: 'Manuscripts',
  sessionCwd: '/tmp/workspace', agentPreset: 'standard',
  emailTime: '09:00', emailTimeZone: 'Asia/Shanghai', emailLookbackHours: 24,
}, { getSchedule: () => activeSchedule })

async function call(path, method, body) {
  const handler = routes.get(path)?.handler
  if (!handler) throw new Error('route not found: ' + path)
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path
  let status = 200
  let payload = null
  const res = {
    writeHead(code) { status = code },
    end(chunk) { payload = chunk ? JSON.parse(String(chunk)) : null },
  }
  await handler(req, res)
  return { status, payload }
}

let failures = 0
const check = (name, cond, extra = '') => {
  if (cond) console.log(`OK  ${name}${extra ? '  ' + extra : ''}`)
  else { failures++; console.error(`FAIL ${name}${extra ? '  ' + extra : ''}`) }
}

// 1. invalid migration target is rejected and settings stay unchanged
const bad = await call('/manuscript-desk/settings', 'POST', {
  statuses: ['初审', '外审'],
  migrations: [{ from: '返修', to: '不存在' }],
})
check('invalid migration target rejected', bad.status === 400 && bad.payload?.ok === false)
check('settings unchanged after rejected migration', (await ops.loadStatuses(root)).includes('返修'))

// 2. deleting a status migrates its manuscripts and records progress
const migrated = await call('/manuscript-desk/settings', 'POST', {
  statuses: ['初审', '外审'],
  migrations: [{ from: '返修', to: '外审' }],
})
check('status deletion with migration succeeds', migrated.status === 200 && migrated.payload?.ok === true)
const after = await ops.readManuscript(root, 'MS-1')
check('manuscript status migrated', after.meta.status === '外审')
check('migration appended to progress', after.body.includes('删除状态迁移：返修 → 外审'))
check('settings saved without removed status', !(await ops.loadStatuses(root)).includes('返修'))

// 3. email-automation: DSH schedule task + manual run
const autoInitial = await call('/manuscript-desk/email-automation', 'GET')
check('automation initial state',
  autoInitial.status === 200 && autoInitial.payload.value.available === true && autoInitial.payload.value.task === null)
check('automation initial schedule defaults',
  autoInitial.payload.value.time === '09:00' && autoInitial.payload.value.timeZone === 'Asia/Shanghai')
const scheduled = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: true, time: '09:30', timeZone: 'Asia/Shanghai',
})
check('schedule creates active task',
  scheduled.status === 200 && scheduled.payload.value.task?.status === 'active'
  && scheduled.payload.value.time === '09:30' && scheduled.payload.value.task?.time === '09:30')
const createCall = scheduleCalls.find(c => c.op === 'create')
check('schedule uses DSH daily timing and target',
  createCall?.req.timing.kind === 'daily' && createCall.req.timing.daily.time === '09:30:00'
  && createCall.req.target.kind === 'new' && createCall.req.target.create.cwd === '/tmp/workspace'
  && createCall.req.target.create.agentPreset === 'standard')
check('task prompt is account-scoped and marked',
  createCall?.req.prompt.includes('account="account3"') && createCall.req.prompt.includes('email-organize'))
const run = await call('/manuscript-desk/email-automation', 'POST', { action: 'run' })
check('manual run starts a new session',
  run.status === 200 && run.payload.value.started === true && run.payload.value.sessionId === 'session-test-mail')
const paused = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: false, time: '09:30', timeZone: 'Asia/Shanghai',
})
check('schedule pause updates task', paused.payload.value.task?.status === 'paused')
const badTz = await call('/manuscript-desk/email-automation', 'POST', {
  action: 'schedule', enabled: true, time: '09:30', timeZone: 'Not/AZone',
})
check('invalid timezone rejected', badTz.status === 400)
const autoState = await ops.loadEmailAutomation(root)
check('automation state persisted', autoState.taskId === 'schedule-test-1' && autoState.time === '09:30')
activeSchedule = null
const unavailable = await call('/manuscript-desk/email-automation', 'GET')
check('unavailable schedule service reported', unavailable.payload.value.available === false && Boolean(unavailable.payload.value.reason))
activeSchedule = schedule

// 4. delete manuscript route removes the note file only
const del = await call('/manuscript-desk/delete', 'POST', { manuscript_id: 'MS-1' })
check('manuscript delete succeeds', del.status === 200 && del.payload?.value?.manuscript_id === 'MS-1')
check('manuscript file removed', !existsSync(join(root, 'Manuscripts', 'MS-1.md')))
check('other manuscript untouched', existsSync(join(root, 'Manuscripts', 'MS-2.md')))
check('settings untouched by manuscript delete', JSON.stringify(JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')).statuses) === '["初审","外审"]')

// 4. deleting a missing manuscript / invalid id is explicit
const missing = await call('/manuscript-desk/delete', 'POST', { manuscript_id: 'MS-1' })
check('missing manuscript returns 404', missing.status === 404)
const badId = await call('/manuscript-desk/delete', 'POST', { manuscript_id: '../settings' })
check('path-like manuscript id rejected', badId.status === 400)
check('settings file still present after rejected path id', existsSync(join(root, 'settings.json')))

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`)
process.exitCode = failures === 0 ? 0 : 1

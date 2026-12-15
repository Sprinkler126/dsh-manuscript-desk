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
registerPanelRoutes(ctx, { root, account: 'account1', folderPrefix: 'Manuscripts' })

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

// 3. delete manuscript route removes the note file only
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
